import { parse } from 'csv-parse/sync';
import { model } from '../config/gemini.js';
import { EXPECTED_COLUMNS } from '../constants/columns.js';

/**
 * Retry wrapper for Gemini calls.
 * On a 429 rate-limit response it waits the suggested delay (or 15s fallback)
 * and tries up to `maxRetries` times before throwing.
 */
const retryGemini = async (promptFn, maxRetries = 3) => {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await promptFn();
    } catch (err) {
      const is429 = err?.message?.includes('429') || err?.status === 429;
      if (is429 && attempt < maxRetries) {
        const match = err.message?.match(/"retryDelay":"(\d+)s"/);
        const waitMs = match ? parseInt(match[1]) * 1000 : 15000;
        console.warn(`Gemini 429 on attempt ${attempt}/${maxRetries}. Waiting ${waitMs / 1000}s...`);
        await new Promise(r => setTimeout(r, waitMs));
      } else {
        throw err;
      }
    }
  }
};

/**
 * POST /api/upload-csv
 * Receives a CSV file, uses Gemini to semantically map columns
 * to the ML expected schema, and returns the mapped data.
 */
const uploadCsv = async (req, res, next) => {
  try {
    if(!req.file) {
      return res.status(400).json({ detail: 'No file uploaded.' });
    }

    if(!req.file.originalname.endsWith('.csv')) {
      return res.status(400).json({ detail: 'Only CSV files are allowed.' });
    }

    const csvString = req.file.buffer.toString('utf-8');
    let records;
    try {
      records = parse(csvString, {
        columns: true,       // Use first row as headers
        skip_empty_lines: true,
        trim: true,
      });
    }
    catch (err) {
      return res.status(400).json({ detail: `Failed to read CSV: ${err.message}` });
    }

    if (records.length === 0) {
      return res.status(400).json({ detail: 'CSV file is empty or has no data rows.' });
    }

    const uploadedColumns = Object.keys(records[0]);

    // --- 3. Smart Column Mapping: direct match first, Gemini only as fallback ---
    const IDENTIFIER_COLUMNS = ['car_name', 'vehicle_id'];
    const ALL_REQUIRED = [...EXPECTED_COLUMNS, ...IDENTIFIER_COLUMNS];
    const uploadedLower = uploadedColumns.map(c => c.toLowerCase().trim());

    // Check if all required columns are already present (exact or lowercase match)
    const directMapping = {};
    let allDirectlyMatched = true;

    for (const required of ALL_REQUIRED) {
      const exactIdx = uploadedColumns.indexOf(required);
      if (exactIdx !== -1) {
        directMapping[uploadedColumns[exactIdx]] = required;
        continue;
      }
      const lowerIdx = uploadedLower.indexOf(required.toLowerCase());
      if (lowerIdx !== -1) {
        directMapping[uploadedColumns[lowerIdx]] = required;
        continue;
      }
      allDirectlyMatched = false;
      break;
    }

    let columnMapping;

    if (allDirectlyMatched) {
      console.log('Direct column match succeeded — skipping Gemini API call.');
      columnMapping = directMapping;
    } else {
      // Build AI mapping prompt only when columns need semantic resolution
      const mappingPrompt = `
      I have an uploaded dataset with these raw column names: ${JSON.stringify(uploadedColumns)}
      My Machine Learning model requires EXACTLY these standard sensor columns: ${JSON.stringify(EXPECTED_COLUMNS)}.
      Additionally, it strictly requires two identifier columns: 'car_name' and 'vehicle_id'.
      
      Task: Map the raw uploaded columns to their corresponding standard sensor columns OR identifier columns ('car_name', 'vehicle_id') based on semantic meaning.
      Rules:
      1. Return ONLY a valid JSON object. Do not include markdown formatting (like \`\`\`json), no explanations, just the raw JSON brackets.
      2. The JSON keys MUST be the raw uploaded columns.
      3. The JSON values MUST be the matching standard column.
      4. If an uploaded column does not logically match any standard sensor column or identifier, DO NOT include it in the JSON object.
      
      Example output format:
      {
          "RPM Reading": "engine_rpm",
          "Temp_C": "engine_temp_celsius",
          "Car Model": "car_name",
          "VIN": "vehicle_id"
      }
      `;

      console.log(`Sending to Gemini: ${JSON.stringify(uploadedColumns)}`);
      const mappingResponse = await retryGemini(() => model.generateContent(mappingPrompt));
      let responseText = mappingResponse.response.text().trim();
      console.log(`Raw Gemini Response:\n${responseText}`);

      responseText = responseText.replace(/```json/g, '').replace(/```/g, '').trim();

      try {
        columnMapping = JSON.parse(responseText);
      } catch (err) {
        console.error(`JSON Parse Error: ${err.message}`);
        return res.status(500).json({
          detail: `Gemini returned invalid JSON mapping: ${responseText}`,
        });
      }

      console.log(`Parsed Mapping: ${JSON.stringify(columnMapping)}`);
    }

    // --- 4. Rename columns using the AI mapping ---
    const renamedRecords = records.map((row) => {
      const newRow = {};
      for (const [oldCol, value] of Object.entries(row)) {
        const newCol = columnMapping[oldCol] || oldCol;
        newRow[newCol] = value;
      }
      return newRow;
    });

    // --- 4.5. Verify Identifiers (car_name, vehicle_id) exist in every row ---
    let missingCarNameCount = 0;
    let missingVehicleIdCount = 0;
    
    renamedRecords.forEach(row => {
      const cName = row['car_name'];
      const vId = row['vehicle_id'];
      if (!cName || String(cName).trim() === '' || String(cName) === 'NaN') {
        missingCarNameCount++;
      }
      if (!vId || String(vId).trim() === '' || String(vId) === 'NaN') {
        missingVehicleIdCount++;
      }
    });

    if (missingCarNameCount > 0 || missingVehicleIdCount > 0) {
      return res.status(400).json({
        status: 'error',
        detail: 'Dataset is missing critical vehicle identifiers.',
        missing_car_name_count: missingCarNameCount,
        missing_vehicle_id_count: missingVehicleIdCount,
        total_rows: records.length
      });
    }

    // --- 5. Filter expected ML columns but preserve metadata (vehicle_id, car_name) ---
    const availableCols = EXPECTED_COLUMNS.filter(
      (col) => renamedRecords[0] && col in renamedRecords[0]
    );

    const filteredRecords = renamedRecords.map((row) => {
      return { ...row }; // Keep all columns including metadata
    });

    // --- 6. Calculate null/missing values per ML column ---
    const nullCounts = {};
    for (const col of availableCols) {
      nullCounts[col] = 0;
      for (const row of filteredRecords) {
        const val = row[col];
        if (val === null || val === undefined || val === '' || val === 'NaN') {
          nullCounts[col]++;
        }
      }
    }
    const totalMissing = Object.values(nullCounts).reduce((sum, count) => sum + count, 0);

    /*
    const dqPrompt = `I have a vehicle telemetry dataset with ${filteredRecords.length} rows. The count of missing (null) values per column is: ${JSON.stringify(nullCounts)}. Write a short 2-sentence professional summary for the user about the quality of this dataset and if any sensors are heavily missing.`;
    const dqResponse = await retryGemini(() => model.generateContent(dqPrompt));
    const dqSummary = dqResponse.response.text().trim();
    */
    // --- 7. Generate Data Quality Assessment (local, no Gemini quota used) ---
    const heavilyMissing = Object.entries(nullCounts)
      .filter(([, count]) => (count / filteredRecords.length) > 0.1)
      .map(([col]) => col.replace(/_/g, ' '));

    let dqSummary;
    if (totalMissing === 0) {
      dqSummary = `The dataset is complete with ${filteredRecords.length.toLocaleString()} rows and all ${availableCols.length} sensor columns fully populated — no missing values detected. The telemetry quality is excellent and ready for AI inference without any imputation.`;
    } else if (heavilyMissing.length > 0) {
      dqSummary = `The dataset contains ${filteredRecords.length.toLocaleString()} rows with ${totalMissing.toLocaleString()} total missing values across ${availableCols.length} sensor columns. The following sensors are heavily missing (>10% null): ${heavilyMissing.join(', ')} — consider cleaning these fields before running AI diagnosis.`;
    } else {
      dqSummary = `The dataset contains ${filteredRecords.length.toLocaleString()} rows with ${totalMissing.toLocaleString()} minor missing values spread across ${availableCols.length} sensor columns. Data quality is acceptable; null values have been zero-filled for safe AI inference.`;
    }
    console.log('DQ summary generated locally (no API call used).');

    // --- 8. Clean records (safe parsing for ML cols, preserve metadata) ---
    const cleanedRecords = filteredRecords.map((row) => {
      const cleanRow = {};
      for (const [key, val] of Object.entries(row)) {
        if (availableCols.includes(key)) {
          // It's an ML sensor column - parse as float or fallback to 0
          cleanRow[key] = (val === null || val === undefined || val === '' || val === 'NaN')
            ? 0
            : parseFloat(val) || 0;
        } else {
          // It's metadata (e.g. vehicle_id, car_name) - preserve exact string
          cleanRow[key] = val;
        }
      }
      return cleanRow;
    });

    // --- 9. Return response (matching FastAPI response structure exactly) ---
    return res.json({
      status: 'success',
      message: 'Dataset columns intelligently mapped.',
      total_rows: records.length,
      ai_mapping: columnMapping,
      mapped_features_count: availableCols.length,
      missing_features: EXPECTED_COLUMNS.filter((c) => !availableCols.includes(c)),
      null_counts: nullCounts,
      total_missing_fields: totalMissing,
      dq_summary: dqSummary,
      data_preview: cleanedRecords.slice(0, 500),
      full_data: cleanedRecords,
    });
  } catch (err) {
    console.error(`Unexpected Error: ${err.message}`);
    next(err);
  }
};

export { uploadCsv };
