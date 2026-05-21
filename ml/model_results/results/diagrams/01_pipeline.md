```mermaid
flowchart LR
  A[Data Input] --> B[Preprocess]
  B --> C[Correlation Filter]
  C --> D[Feature Set]
  D --> E[Model Training]
  E --> F[Fault Scores]
  E --> G[Severity Score]
  F --> H[Output CSV]
  G --> H
  H --> I[Dashboard View]
```
