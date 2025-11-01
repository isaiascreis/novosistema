# Overview

This ERP system is a full-stack web application designed for travel agencies, primarily focusing on a Sales Module. It manages the entire sales lifecycle, including client, supplier, and passenger management, multi-item sales, installment payments, and document generation. The system aims to streamline travel sales operations, enhancing efficiency and accuracy for travel agencies. Its market potential lies in revolutionizing how small to medium-sized travel businesses manage their sales and financial processes. Key capabilities include automatic revenue recognition for overpayments, mandatory linking of financial transactions to sales for traceability, a dedicated full-screen page for financial entries, and a comprehensive reservation audit system.

# User Preferences

Preferred communication style: Simple, everyday language.

# System Architecture

## Frontend Architecture

**Technology Stack:** Vanilla JavaScript with server-side rendering, native DOM manipulation, and the Fetch API. It implements a Single-Page Application (SPA) pattern with tab-based navigation and a responsive design featuring Mondial brand colors (royal blue #2563eb and orange #f97316). Complex data entry views utilize dedicated full-screen pages instead of modals.

## Backend Architecture

**Technology Stack:** Node.js with Express.js, employing a RESTful API design. It features modular route organization, PostgreSQL database interaction via the `pg` driver, environment-based configuration with `dotenv`, and input validation using `express-validator`.

**Key Design Decisions:**
- **Sales Management:** Sequential sales numbering, automated calculations, three liquidation scenarios per item, and a sales auditing system.
- **Financial Integration:** Automatic generation of accounts receivable and payable, DRE report system, interactive bank statement with reconciliation, cross-entity financial forms, and an automatic REPASSE system. Includes intelligent revenue recognition for supplier overpayments, a card fee system with automatic expense posting, and checkbox-based status filters for financial transactions. Permission-based editing for liquidated transactions. **Boleto Financing for Direct Client-Supplier Payments:** When creating a "Cliente → Fornecedor (Direto)" payment with method "Boleto", the system captures financing details (bank: KOIN/Santander/Multicrédito, number of installments, installment amount, first/last payment dates) in `pagamento_metadata` JSONB field. These details are displayed in the contract template as an expandable financing details section below the financial entry.
- **Workflow & Status:** Implements a state machine for the sales lifecycle and handles legitimate zero values for numeric inputs.
- **Authentication & Authorization:** CPF-based login with Argon2id hashing, session management, account lockout, and hierarchical role-based access control. Supervisor selection dropdown filters to show only active users.
- **Document Generation:** Server-side PDF generation for contracts using PDFKit, with dynamic content and print-optimized CSS.
- **Data Management:** Transactional item deletion and reordering, consolidated passenger logic, and robust deletion safety.
- **User Interface & Experience:** Standardized typography, age display with icons for passengers, comprehensive client/passenger profile views, advanced filtering, and a dedicated full-screen financial launch page. A modern login page features a travel agency theme with glassmorphism design, tropical background, and floating travel icons.
- **System Robustness:** Defensive null checks, safe form reset functions, clear separation of concerns, robust error handling, and array validation before iteration in critical endpoints.
- **Financial Projection (Cash Flow):** Visualizes daily bank balance evolution with customizable filters and a Chart.js line graph, including Lucro Necessário/Lucro Ideal Analysis.
- **Recurring Transactions:** Supports automated recurrence for receivables and payables.
- **Liquidation System:** Dedicated modal for total and partial liquidation.
- **CRM 360° Module (WhatsApp Integration):** Complete customer service module with WhatsApp Business API integration. Features a modern UI with conversation management, auto-refresh for messages, comprehensive filtering, message sending (text, audio, attachments), WhatsApp webhook integration, Socket.IO for real-time updates, agent assignment, multi-format audio playback, emoji picker, and comprehensive error logging. Includes a dual-mode phone registration system, credential diagnostics, audio recording/sending, user activity tracking, and WhatsApp reply functionality with quoted messages. Optimized conversation loading and role-based access control. Comprehensive client data editing with 5-tab modal interface. **Transfer History Display:** Visual history of conversation transfers in the sidebar panel, showing previous agent → new agent, who performed the transfer, and timestamp. Automatically refreshes after new transfers. **Manual Unread Marking:** Users can manually mark conversations as unread (similar to WhatsApp native app) via action button (🔴). Marked conversations display an animated orange badge (🔴) with pulse effect to differentiate from natural unread messages. Database field: `marcada_nao_lida` (boolean). Endpoint: POST /api/whatsapp/conversas/:id/marcar-nao-lida with real-time Socket.IO sync. **Profile Photos Display:** Automatic display of WhatsApp profile photos in conversation list and chat header with intelligent fallback to colored initials when photo is unavailable or fails to load.
    - **Media Caching System:** Intelligent cache system for WhatsApp media to prevent redundant API calls. Handles expired media gracefully (HTTP 400 with error_subcode 33, 404, 410).
    - **Auto-Assignment System:** Configurable automatic conversation assignment to agents.
    - **Conversation Repair System:** Director-only tool to fix conversations with missing WhatsApp numbers.
    - **Duplicate Conversation Detection & Consolidation:** Intelligent system to handle WhatsApp number variants, prevent duplicate conversation creation, and consolidate existing duplicates.
    - **Unanswered Messages System:** Automatic detection and manual override for conversations awaiting agent response.
    - **Media Caching System:** Intelligent cache system for WhatsApp media to prevent redundant API calls.
    - **Notifications Bar:** Inline notification system for unassigned conversations with auto-refresh.
    - **Multi-Line Phone Identification:** Visual system to identify the WhatsApp business line that received each message. Blue badge (5472) for phone_number_id 837596492770358, Orange badge (1106) for phone_number_id 823281037535923.
    - **Multi-Line Support:** Database constraint `UNIQUE(numero_whatsapp, phone_number_id)` allows same client to have separate conversations on different company lines. Automatic migration of legacy conversations (phone_number_id = NULL) occurs when new messages arrive.
    - **Categorized Message Templates:** Message templates (mensagens prontas) organized into three categories: Geral (general, gray #718096), Follow-up (blue #3b82f6), and Cobrança (billing, orange #f59e0b). Database has CHECK constraint ensuring valid categories. Backend returns grouped structure `{ geral: [], 'follow-up': [], cobranca: [] }`. Frontend displays categorized list with visual separators and color-coded borders. Autocomplete shows 120-character message preview with category badge. Category selection includes visual icons in form.
    - **WhatsApp Business API Templates System:** Complete system for sending approved WhatsApp Business templates with manual variable control. Features template synchronization from WABA (available to all users), database storage with variable detection ({{1}}, {{2}}, {{3}}), category-grouped modal interface, dynamic form generation with intelligent suggestions ({{1}}=client name, {{2}}=destination/package, {{3}}=protocol number from linked reservation), real-time preview as user edits, and special chat visualization with green "📋 Template Aprovado" badge. All variables are editable before sending. API-compliant payload structure for WhatsApp Cloud API v21.0. Database table: `whatsapp_templates` with fields (template_name, waba_id, categoria, idioma, corpo_mensagem, num_variaveis, status). Endpoints: GET /api/whatsapp/templates/sincronizar (sync from Meta), GET /api/whatsapp/templates (list available), POST /api/whatsapp/enviar-template (send with variables). Phone number blocking system prevents interactions with test numbers via BLOCKED_PHONE_NUMBER_IDS constant.
    - **WhatsApp Business Calling API:** Complete VoIP calling system through WhatsApp Business API. Features outgoing call initiation with visual modal interface, real-time status updates via Socket.IO (discando, ringing, accepted, rejected, ended), automatic call duration tracking, comprehensive call history display in conversation timeline, webhook integration for incoming call events, and modal call interface with animated status indicators. Database table: `whatsapp_chamadas` stores call records with fields (call_id, conversa_id, tipo, status, numero_whatsapp, atendente_id, iniciada_em, aceita_em, encerrada_em, duracao_segundos, metadata). Endpoints: POST /api/whatsapp/iniciar-chamada (initiate call), POST /api/whatsapp/atualizar-chamada/:call_id (update status), GET /api/whatsapp/conversas/:id/chamadas (call history). Real-time events: chamada_iniciada, chamada_recebida, chamada_atualizada. Call history integrated in chat timeline with visual indicators showing call type (incoming/outgoing), status, duration, and timestamp.
- **Goals and Rewards System:** Comprehensive goal management system for sales targets.
- **Commissions Report:** Comprehensive reporting for sales commissions with accurate status tracking (considers both liquidation status and zero balance for determining paid commissions). Features organized display grouped by salesperson with visual separators, detailed breakdown of partial payments showing total value, amount paid, and outstanding balance, and intelligent navigation from financial entries back to associated sales.
- **Expense Analysis Dashboard:** Visual dashboard for expense tracking.
- **Client Assignment System:** Hierarchical client assignment with access control.
- **Supplier Management:** Comprehensive supplier system with service type selection and commission tracking.
- **Data Validation & Normalization:** Automatic normalization and validation of payment methods.
- **Visual Chart of Accounts Selector:** Modern modal interface for selecting chart of accounts categories with hierarchical tree structure, search functionality, colored icons, and tab-based navigation for revenues/expenses. Replaces confusing dropdowns with intuitive card-based selection.
- **Landing Page SaaS:** Professional landing page for selling the system as SaaS, featuring a hero section, feature showcase, pricing, contact form with lead capture, and smooth scroll navigation.
- **AI Chatbot Widget:** Intelligent chatbot on the landing page powered by OpenAI GPT-4o-mini, providing knowledge base access, conversation history, typing indicators, and smart CTAs.
- **Reservations Calendar (Calendário de Reservas):** Intelligent reservation management system with 3-tab interface, task management, hierarchical access control, urgent task notifications, and automatic task generation. Backend uses secure parameterized SQL queries and handles JSONB arrays. Features automatic task assignment to sales representative, bulk task creation (6 tasks at once), and "Go to Reservation" navigation button.
- **Reservation Audit System:** Comprehensive audit control system where directors can lock reservations (vendas) to make them read-only for sellers. When a reservation is audited, sellers cannot edit the sale data, add/edit/delete items, or modify attachments. Only directors can audit/unaudit reservations. The system tracks audit history with timestamps, auditor identification, and displays a visual "🔒 AUDITADA" badge in the UI. All item-related endpoints (POST, PUT, DELETE, reorder) validate audit status before allowing modifications. Database fields: `auditada`, `data_auditoria`, `auditada_por_usuario_id`, `desauditada_em`, `desauditada_por_usuario_id`. Endpoints: POST /api/vendas/:id/auditar and POST /api/vendas/:id/desauditar.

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
- WhatsApp Business API (via Meta Cloud API webhook). WABA Configuration: WhatsApp Business Account ID `1235510418335411`, Phone Number ID `837596492770358`.
- OpenAI GPT-4o-mini (via `OPENAI_API_KEY` environment variable).