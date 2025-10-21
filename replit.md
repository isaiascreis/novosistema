# Overview

This ERP system is a full-stack web application designed for travel agencies, primarily focusing on a Sales Module. It manages the entire sales lifecycle, including client, supplier, and passenger management, multi-item sales, installment payments, and document generation. The system aims to streamline travel sales operations, enhancing efficiency and accuracy for travel agencies. Its market potential lies in revolutionizing how small to medium-sized travel businesses manage their sales and financial processes. Key capabilities include automatic revenue recognition for overpayments, mandatory linking of financial transactions to sales for traceability, and a dedicated full-screen page for financial entries.

# User Preferences

Preferred communication style: Simple, everyday language.

# System Architecture

## Frontend Architecture

**Technology Stack:** Vanilla JavaScript with server-side rendering, native DOM manipulation, and the Fetch API. It implements a Single-Page Application (SPA) pattern with tab-based navigation and a responsive design featuring a gradient purple theme. Complex data entry views utilize dedicated full-screen pages instead of modals.

## Backend Architecture

**Technology Stack:** Node.js with Express.js, employing a RESTful API design. It features modular route organization, PostgreSQL database interaction via the `pg` driver, environment-based configuration with `dotenv`, and input validation using `express-validator`.

**Key Design Decisions:**
- **Sales Management:** Sequential sales numbering, automated calculations, three liquidation scenarios per item, and a sales auditing system.
- **Financial Integration:** Automatic generation of accounts receivable and payable, DRE report system, interactive bank statement with reconciliation, cross-entity financial forms, and an automatic REPASSE system. Includes intelligent revenue recognition for supplier overpayments, a card fee system with automatic expense posting, and checkbox-based status filters for financial transactions. Permission-based editing for liquidated transactions.
- **Workflow & Status:** Implements a state machine for the sales lifecycle and handles legitimate zero values for numeric inputs.
- **Authentication & Authorization:** CPF-based login with Argon2id hashing, session management, account lockout, and hierarchical role-based access control.
- **Document Generation:** Server-side PDF generation for contracts using PDFKit, with dynamic content and print-optimized CSS.
- **Data Management:** Transactional item deletion and reordering, consolidated passenger logic, and robust deletion safety.
- **User Interface & Experience:** Standardized typography, age display with icons for passengers, comprehensive client/passenger profile views, advanced filtering, and a dedicated full-screen financial launch page. **Modern Login Page:** Travel agency-themed login with glassmorphism card design, tropical beach background, floating travel icons (✈️🌴🏖️🧳🌊🗺️), ocean gradient colors (turquoise/blue/green), smooth animations, and fully responsive mobile layout. Features Poppins font, emoji-based field icons, and vibrant orange CTA button.
- **System Robustness:** Defensive null checks, safe form reset functions, clear separation of concerns, and robust error handling.
- **Financial Projection (Cash Flow):** Visualizes daily bank balance evolution with customizable filters, multi-account selection, and a Chart.js line graph. Includes Lucro Necessário/Lucro Ideal Analysis.
- **Recurring Transactions:** Supports automated recurrence for receivables and payables.
- **Liquidation System:** Dedicated modal for total and partial liquidation.
- **CRM 360° Module (WhatsApp Integration):** Complete customer service module with WhatsApp Business API integration. Features a modern UI with a clean conversation list, larger avatars, hover actions, and pinned conversations. Includes auto-refresh for messages (every 5 seconds) with intelligent pause during audio playback, conversation management (pin/unpin, delete with permissions), comprehensive filtering (SLA status, agent/supervisor, unanswered messages), message sending (text, audio, attachments), WhatsApp webhook integration, Socket.IO for real-time updates, agent assignment, multi-format audio playback with interruption protection, emoji picker, and comprehensive error logging. Implements a dual-mode phone registration system (direct activation or step-by-step verification) and a credential diagnostics tool. Protected against duplicate message sends. Supports new contact messaging with automatic person creation and number validation. Features a complete message deletion system with dual authorization, soft-delete, WhatsApp API integration for remote deletion, and Socket.IO real-time sync. Includes audio recording and sending workflow with MediaRecorder API, OGG to MP3 conversion using FFmpeg, and delivery as documents. Tracks user activity with real-time display of user info and time since last message. Optimized conversation loading with single HTTP request. Implements role-based access control for conversations and a rebuilt transfer system with visual toast notifications. **Auto-Assignment System:** Configurable automatic conversation assignment that assigns conversations to agents when they send the first message. Controlled via WhatsApp settings modal with toggle switch, respecting unassigned/free conversation status, stored in `config_sistema` table with key `whatsapp_atribuicao_automatica`. **Conversation Repair System:** Director-only tool to automatically fix conversations with missing WhatsApp numbers (`numero_whatsapp` NULL). Recovers numbers from linked pessoa records (pessoa.telefone field), prevents dangerous fallbacks using cached values, blocks opening conversations without valid numbers with clear error messages, and provides detailed feedback for manual intervention when automatic recovery is impossible. **Duplicate Conversation Detection & Consolidation:** Intelligent system that handles WhatsApp number variants (with/without 9th digit for Brazilian numbers). Function `gerarVariantesNumero()` generates both variants (e.g., 556291767571 ↔ 5562991767571), `buscarConversaPorVariantes()` searches for any variant and always returns the oldest conversation (ORDER BY ASC), webhook automatically uses variant search to prevent duplicate creation. Includes GET `/api/whatsapp/duplicatas` endpoint to list duplicate conversation groups and POST `/api/whatsapp/consolidar-duplicadas` to atomically move all messages to the oldest conversation and delete duplicates. **Unanswered Messages System:** Automatic detection and manual override for conversations awaiting agent response with `pendente_resposta` field, auto-marks when client sends message, auto-clears when agent responds, includes "📩 Não Respondidas" filter and "✅ OK, Resolvido" button. **Audio Playback Protection:** Auto-refresh polling pauses automatically when audio is playing (event listeners on play/pause/ended) to prevent interruption. **Scroll Position Management:** System saves scroll position before refresh and restores proportional position after update to prevent automatic jump to top. **Media Caching System:** Intelligent cache system for WhatsApp media (images, audio, video, documents) that downloads from WhatsApp API only on first request and serves from local cache (`/tmp/whatsapp_media/`) on subsequent requests, identified by unique `whatsapp_message_id`, preventing redundant API calls and improving performance. Files are cached with proper MIME types and served with long-term browser cache headers (1 year). **Notifications Bar:** Clean inline notification system at top of WhatsApp screen showing unassigned conversations count with discrete icons and brand colors (purple/blue gradient). Auto-refreshes every 30 segundos when in attendance mode. Modal displays list of unassigned active conversations with "Atender" button for quick assignment. Uses GET `/api/whatsapp/conversas-nao-atribuidas` and `/conversas-nao-atribuidas/count` endpoints filtering by `atendente_id IS NULL` and `status = 'ativa'`. Extensible design for future notification types. **Multi-Line Phone Identification:** Visual system to identify which company WhatsApp number (business line) received each message. Webhook captures `value.metadata.phone_number_id` and `display_phone_number` from WhatsApp Business API, stores in both `conversas` and `mensagens` tables. Database table `numeros_whatsapp` maps phone_number_id to customizable aliases (apelido) and colors. Chat header displays a visual badge with the line's nickname and custom color gradient. Backend routes include LEFT JOIN with `numeros_whatsapp` returning `telefone_apelido`, `telefone_cor`, and `telefone_display`. Sticky CSS positioning ensures chat input bar remains visible regardless of alert notifications.
- **Goals and Rewards System:** Comprehensive goal management system for sales targets with flexible configuration and incentive rules.
- **Commissions Report:** Comprehensive reporting for sales commissions with advanced filtering, status tracking, and liquidation functionality.
- **Expense Analysis Dashboard:** Visual dashboard for expense tracking with period filters, category breakdown, summary cards, and drill-down capability.
- **Client Assignment System:** Hierarchical client assignment with `usuario_atribuido_id` field. Access control ensures `vendedores` see their assigned clients, `supervisores` see their team's, and `diretores` see all. Includes client search in sales forms.
- **Supplier Management:** Comprehensive supplier system with service type selection, commission tracking, and contact management. Unified service type mapping ensures correct item modal display.
- **Data Validation & Normalization:** Payment methods are automatically normalized to lowercase with type validation and trimming in backend routes (contas_pagar and contas_receber) to ensure database constraint compliance. Widget API calls include credentials for proper session authentication.
- **Landing Page SaaS:** Professional landing page (`landing.html`) for selling the system as SaaS. Features hero section with tropical imagery, complete feature showcase (9 cards), benefits section, pricing (R$ 299/mês), contact form with lead capture to PostgreSQL (`leads` table), and smooth scroll navigation. Ocean gradient theme consistent with login page.
- **AI Chatbot Widget:** Intelligent chatbot on landing page powered by OpenAI GPT-4o-mini. Floating widget with glassmorphism design, comprehensive knowledge base about all system features, conversation history support, typing indicators, smart CTAs that suggest demo when relevant, and responsive mobile layout. Accepts `OPENAI_API_KEY` environment variable for AI integration.

## Data Storage

**Database:** PostgreSQL, accessed via the `pg` driver with connection pooling. The normalized relational schema manages clients, passengers, suppliers, users, sales, sale items, payments, documents, accounts receivable/payable, bank accounts, hierarchical chart of accounts, company configurations, and CRM data.

# External Dependencies

**Third-Party NPM Packages:**
- `express`: Web application framework.
- `pg`: PostgreSQL client for Node.js.
- `cors`: Cross-Origin Resource Sharing middleware.
- `dotenv`: Environment variable management.
- `express-validator`: Request validation middleware.
- `pdfkit`: PDF document generation library.
- `uuid`: Unique identifier generation.
- `socket.io`: Real-time bidirectional event-based communication.

**System Dependencies:**
- `ffmpeg`: Audio/video processing for OGG to MP3 conversion in WhatsApp audio messages.

**Frontend Libraries (CDN):**
- `flatpickr`: Date picker for forms.
- `Chart.js`: Data visualization library.
- `socket.io-client`: Socket.IO client library.

**Database:**
- PostgreSQL database (connection via `DATABASE_URL` environment variable).

**Key Integration Points:**
- PDF generation for sales documents.
- WhatsApp Business API (via Meta Cloud API webhook). WABA Configuration: WhatsApp Business Account ID `1235510418335411` must be subscribed to the app via Graph API (`POST /v18.0/{WABA_ID}/subscribed_apps`). Phone Number ID is `837596492770358`.
- **WhatsApp wa_id Architecture:** WhatsApp uses `wa_id` (WhatsApp ID) as the immutable identifier, which is the phone number originally registered on the account. Legacy accounts (pre-2010) may have `wa_id` WITHOUT the 9th digit, even if the current dialable number has it. System receives messages using exact `wa_id` from `message.from` without normalization, and for new outbound contacts, tries with 9 first (modern format) letting WhatsApp API resolve the correct `wa_id`.
- **International WhatsApp Support:** System supports multi-country DDI codes (1-USA, 34-Spain, 351-Portugal, 54-Argentina, 55-Brazil, etc). Error messages include guidance for international number formats.
- **Timezone & 24h Window:** All WhatsApp message timestamps stored as `timestamptz` (timestamp with timezone) using WhatsApp's authoritative `message.timestamp` (epoch seconds) via `to_timestamp()`. The 24-hour message window is calculated server-side in UTC pure SQL (EXTRACT EPOCH FROM NOW() AT TIME ZONE 'UTC' - enviado_em) to ensure consistent validation regardless of client timezone. Frontend consumes the `janela24h_ativa` boolean from backend.