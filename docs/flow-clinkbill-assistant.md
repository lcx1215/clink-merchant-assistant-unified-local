# ClinkBill Ask Assistant Flow

```mermaid
flowchart TD
  A["User clicks Ask Assistant in admin"] --> B["Assistant reads safe current-page context"]
  B --> C["User asks or clicks a quick question"]
  C --> D["ClinkBill Agent core searches ClinkBill knowledge base"]
  D --> E{"Reliable answer?"}
  E -->|Yes| F["Return answer with backend reliability state and evidence"]
  F --> G["User opens follow-up page or document"]
  E -->|No| H["Show human handoff entry without confidence badge"]
  H --> I["Create human session"]
  C --> J{"User explicitly asks for human?"}
  J -->|Yes| I
  I --> K["Show submitted status and safety summary"]
  K --> L["Support agent takes over"]
```

## Product Decision

This sandbox uses a portable owned layer:

- ClinkBill page-context contract.
- Assistant request/response contract.
- Backend reliability and evidence policy.
- Human handoff safety summary.
- Local answer composition for development and migration.
