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
- **Sales Management:** Sequential sales numbering, automated calculations (totals, markup, fees, discounts), and three liquidation scenarios per item. Includes a sales auditing system to lock sales.
- **Financial Integration:** Automatic generation of accounts receivable and payable, DRE report system, full-page interactive bank statement with reconciliation, cross-entity financial forms, and an automatic REPASSE system for client-to-supplier payments. Features intelligent revenue recognition for supplier overpayments, creating paired financial transactions for profit accounting. All financial transactions are mandatorily linked to sales for traceability. **Card Fee System:** Manual fee input during liquidation with automatic expense posting; fees are deducted from net profit display (Lucro Líquido = Lucro Bruto - Comissões - Taxas de Cartão). **Filter System:** Checkbox-based status filters in Contas a Receber/Pagar that hide canceled transactions by default; canceled items only appear when explicitly selected in the "Cancelados" filter. **Permission-Based Editing:** Directors can edit liquidated transactions; other roles can only edit pending/partial transactions. **Commission Linking:** Automatically links vendedor_id (cargo='vendedor') or supervisor_id (cargo='supervisor') to commission payment entries for proper beneficiary tracking.
- **Workflow & Status:** Implements a state machine for the sales lifecycle and handles legitimate zero values for numeric inputs.
- **Authentication & Authorization:** CPF-based login with Argon2id hashing, session management, account lockout, and hierarchical role-based access control.
- **Document Generation:** Server-side PDF generation for contracts using PDFKit, with dynamic content population and print-optimized CSS. Contracts use client-friendly language, replacing technical terms like "REPASSE" with simple "Pagamento" labels.
- **Data Management:** Transactional item deletion and reordering, consolidated passenger logic, and robust deletion safety.
- **User Interface & Experience:** Standardized typography with 11px global font size for maximum screen density, age display with icons for passengers, comprehensive client/passenger profile views, advanced filtering for lists, and a dedicated full-screen financial launch page.
- **System Robustness:** Defensive null checks, safe form reset functions, and clear separation of concerns. Robust error handling is implemented across various modules, including financial operations and API calls.
- **Financial Projection (Cash Flow):** Visualizes daily bank balance evolution with customizable filters, multi-account selection, and a Chart.js line graph. Includes Lucro Necessário/Lucro Ideal Analysis.
- **Recurring Transactions:** Supports automated recurrence for receivables and payables.
- **Liquidation System:** Dedicated modal for total and partial liquidation.
- **CRM 360° Module (WhatsApp Integration):** Complete customer service module with WhatsApp Business API integration. **Modern UI (Oct 2025):** Clean, professional conversation list with blue header (#4a90e2), larger avatars (52px) supporting profile photos, hover actions for pin/delete, pinned conversations highlighted with yellow background and pin emoji. Completely rebuilt chat interface with modern clean design featuring avatar in header, rounded input fields, and organized side panel. **Auto-Refresh System:** Automatic polling every 5 seconds to download new messages and update conversation list without manual refresh; new messages automatically appear in active chat with notification integration. **Conversation Management:** Pin/unpin functionality with database persistence (fixada, fixada_em columns), pinned conversations always appear first ordered by pin date; delete functionality restricted to directors with cascade deletion of messages; real-time Socket.IO events for all pin/delete operations ensuring synchronized UI across all connected users. **Conversation Filtering (Oct 2025):** Comprehensive filtering system with SLA status filters (Todas, OK, Atenção, Atrasadas) and atendente/supervisor dropdown filter for viewing conversations by assigned agent; filters work independently and can be combined for precise conversation management. **Features:** 4-column layout with Mondial Turismo branding, message sending (text, audio, attachments), WhatsApp webhook for incoming messages, Socket.IO for real-time updates, agent assignment tracking, automatic client linking, multi-format audio playback with validation, file attachment support (images, PDF, documents), emoji picker, and comprehensive error logging for debugging. Removed "Open in WhatsApp" button for cleaner UX. **Phone Registration System:** Dual-mode registration interface - (1) Direct registration: instant activation by creating a 6-digit PIN (recommended for Cloud API v18.0+), (2) Step-by-step: traditional SMS verification process. Includes credential diagnostics tool accessible via CRM 360° System menu. **Message Sending:** Protected against duplicate sends with button state validation and debug logging. **New Contact Messaging:** Full implementation for creating new conversations with automatic person creation, number validation/formatting, and first message send via WhatsApp API. **Delete-for-Everyone (Oct 2025):** Complete message deletion system with DELETE endpoint (`/whatsapp/mensagens/:id`), dual authorization layer (frontend button visibility + backend API check requiring message author or director role), soft-delete with `deletado_em` timestamp, WhatsApp API integration for remote deletion, Socket.IO real-time sync across all users, exact DOM targeting using `data-db-id` attribute, 24-hour deletion window enforcement, and permission-based access control preventing unauthorized deletions. **Audio Messaging:** Complete audio recording and sending workflow with MediaRecorder API, preview player, and WhatsApp audio message delivery. Audio messages are automatically converted from OGG to MP3 format using FFmpeg for universal mobile compatibility, then sent as documents (type 'document') to support WhatsApp Business accounts not yet approved for audio messaging; includes filename 'audio-message.mp3' and caption '🎤 Mensagem de áudio' for better UX. Conversion is asynchronous with 30-second timeout and comprehensive error handling. **User Activity Tracking:** Real-time display of user info (name, avatar with initials) and time since last message sent, auto-updating every 30 seconds with color-coded status (green for recent, gray for moderate, orange for long idle periods). **Performance Optimization:** Optimized conversation loading with single HTTP request (GET /conversas/:id/mensagens returns both conversation metadata and messages), reducing from 3 requests to 1. **Access Control & Security:** Role-based conversation access - directors see all conversations, other users only see conversations assigned to them or unassigned conversations. Server-side authorization checks prevent unauthorized access to conversations and transfers. Transfer system allows directors to reassign any conversation; other users can only transfer their own assigned conversations or unassigned ones. **Notification System:** Real-time notification system with automatic conversation ordering (latest messages first), unread message badges, and sound alerts. Sound notifications use Web Audio API to generate a discreet ping tone (800Hz sine wave, 150ms duration) with 2-second debounce to prevent repetition. Audio alerts only play when user is logged in and actively viewing the chat module. Unread message counters automatically reset when conversation is opened. Server re-queries conversation data after UPDATE operations to ensure Socket.IO events contain current unread counts and timestamps. **Conversation Transfer (Oct 2025):** Completely rebuilt transfer system using new `/conversas/:id/transferir` route without system messages to avoid database constraint conflicts. Transfer dialog shows attendant selection, visual toast notification with animated source→destination display including user avatars and pulsing arrow animation. Internal toast notification system with animated slide-in effects replaces browser alerts for better UX across all features (success, error, warning, info types). Toast notifications provide comprehensive error handling exclusively through internal UI (no browser alerts).
- **Goals and Rewards System (Metas e Premiações):** Comprehensive goal management system for sales targets with flexible configuration (sales revenue, profit, reservations count) and incentive rules (commission doubling, fixed bonus, custom benefits).
- **Commissions Report (Relatório de Comissões):** Comprehensive reporting for sales commissions with advanced filtering, status tracking, and liquidation functionality.
- **Expense Analysis Dashboard (Análise de Despesas):** Visual dashboard for expense tracking with period filters, category breakdown via pie/bar charts, summary cards (total spent, top category, monthly average), and drill-down capability to detailed transactions.
- **Client Assignment System (Atribuição de Clientes):** Hierarchical client assignment with usuario_atribuido_id field in pessoas table. Access control ensures vendedores see their assigned clients plus unassigned ones, supervisores see their team's clients plus unassigned ones, and diretores see all clients. Transfer functionality allows supervisores to reassign clients within their team and diretores to transfer to any user. Interface displays responsible user in client listings and profiles, with transfer dialog for authorized roles. **Client Search (Oct 2025):** Added search box above client selector in sales form for instant filtering by name.
- **Supplier Management:** Comprehensive supplier system with service type selection (Aéreo, Hotel, Transfer, Pacote, Ingresso, Seguro Viagem, Carro, Taxa), commission tracking per service, and contact management. **Service Type Mapping (Oct 2025):** Unified service type system where "Carro" in supplier registration correctly maps to "Aluguel de Carro" items in sales, ensuring suppliers with car rental services appear in the correct item modals.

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
- WhatsApp Business API (via Meta Cloud API webhook). **WABA Configuration:** WhatsApp Business Account ID `1235510418335411` must be subscribed to the app via Graph API (`POST /v18.0/{WABA_ID}/subscribed_apps`) to receive incoming messages through webhooks. Phone Number ID is `837596492770358`.

## WhatsApp Phone Number Normalization (October 2025)

Implemented robust phone number normalization system to prevent duplicate conversations:

- **normalizarNumeroWhatsApp() function**: Removes non-numeric characters and ensures DDI 55 prefix
- **Applied across all routes**: Message send, template send, audio, attachment, new conversation
- **Dual lookup strategy**: Searches by normalized number OR original format for backward compatibility  
- **Automatic migration**: Updates legacy records to normalized format progressively when messages arrive
- **Prevents duplicates**: Same WhatsApp number always maps to single conversation record
