```mermaid
flowchart LR
  A[Unseen Data] --> B[Missing Check]
  A --> C[Range Check]
  B --> D[Warning Flags]
  C --> D
  A --> E[Model Scores]
  D --> F[Output Report]
  E --> F
```
