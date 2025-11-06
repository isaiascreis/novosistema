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
- **Sales Management:** Sequential sales numbering, automated calculations, three liquidation scenarios per item, and a sales auditing system. Includes "Boleto" financing details capture for direct client-supplier payments.
- **Financial Integration:** Automatic generation of accounts receivable and payable, DRE report system, interactive bank statement with reconciliation, cross-entity financial forms, and an automatic REPASSE system. Includes intelligent revenue recognition for supplier overpayments, a card fee system with automatic expense posting, and checkbox-based status filters for financial transactions. Permission-based editing for liquidated transactions. Supports automated recurrence for receivables and payables. Dedicated modal for total and partial liquidation. **Bank Balance Adjustment System:** Interactive modal for reconciling bank balances with automatic receivable/payable entry generation—calculates system balance from backend (saldo_inicial + movimentações), compares with real balance, and creates compensating entries (RECEITA if real > system, DESPESA if real < system), all marked as liquidated and stored in `movimentacoes_bancarias`.
- **Workflow & Status:** Implements a state machine for the sales lifecycle and handles legitimate zero values for numeric inputs.
- **Authentication & Authorization:** CPF-based login with Argon2id hashing, session management, account lockout, hierarchical role-based access control, and active user filtering for supervisor selection.
- **Document Generation:** Server-side PDF generation for contracts using PDFKit, with dynamic content and print-optimized CSS. Includes a dedicated "Hotel Thank You Letter" feature with a beautiful full-page HTML design (accessible via GET route), featuring the agency logo, personalized passenger names, destination, consultant signature, Instagram QR code (@mondialturismo) for social media engagement, and print-optimized CSS. Users can select which passengers appear on the letter via a modern checkbox modal interface. All user-generated content is HTML-escaped to prevent XSS attacks, and the modal uses secure DOM manipulation with `textContent` instead of `innerHTML`.
- **Data Management:** Transactional item deletion and reordering, consolidated passenger logic, and robust deletion safety.
- **User Interface & Experience:** Standardized typography, age display with icons for passengers, comprehensive client/passenger profile views, advanced filtering, dedicated full-screen financial launch page, modern login page with a travel agency theme, and role-based access control for sensitive dashboards (Evolução de Vendas chart restricted to directors only).
- **System Robustness:** Defensive null checks, safe form reset functions, clear separation of concerns, robust error handling, and array validation before iteration in critical endpoints. **Production-grade stability:** PostgreSQL connection pool with limits (max 20 connections, 10s timeout, 30s idle), global error handlers for uncaught exceptions/unhandled rejections (log and restart), graceful shutdown handlers (SIGTERM/SIGINT) for clean process termination, and comprehensive error logging for debugging. **Variable scope best practice:** All route parameters (req.params) are declared outside try/catch blocks to prevent ReferenceError in error handlers (Nov 2025 fix for media endpoint crash).
- **Financial Projection:** Visualizes daily bank balance evolution with customizable filters and a Chart.js line graph, including Lucro Necessário/Lucro Ideal Analysis.
- **CRM 360° Module (WhatsApp Integration):** Complete customer service module with WhatsApp Business API integration. Features a modern UI with conversation management, real-time updates via Socket.IO, comprehensive filtering, message sending (text, audio, attachments), agent assignment, multi-format audio playback, emoji picker, and comprehensive error logging. Includes dual-mode phone registration, credential diagnostics, audio recording/sending, user activity tracking, WhatsApp reply functionality, optimized conversation loading, role-based access control, and 5-tab client data editing. **Automatic media caching system:** Downloads and caches all incoming WhatsApp media (images, videos, documents, and audio) automatically on webhook receipt, storing them permanently in `/tmp/whatsapp_media` to prevent 30-day expiration. Audio files are automatically converted from OGG to MP3 for better compatibility. System includes intelligent cache detection to avoid redundant downloads and robust fallback handling.
    - **Advanced WhatsApp Features:** Transfer history display, manual unread marking, automatic profile photo display with fallbacks, intelligent media caching, configurable auto-assignment, director-only conversation repair, duplicate conversation detection/consolidation, unanswered messages system, inline notification bar for unassigned conversations, multi-line phone identification, multi-line support with unique constraint (`numero_whatsapp, phone_number_id`), automatic migration of legacy conversations, and **per-user conversation pinning** system with independent pin states stored in `conversation_pins` table (composite key: conversa_id, usuario_id). Modern dropdown menu (⋮) replacing separate action buttons for cleaner interface.
    - **Automatic Cyclic Attendant Distribution System:** Intelligent round-robin assignment of new conversations exclusively to ONLINE attendants. Features real-time status tracking via Socket.IO with multi-socket support (tracks multiple browser tabs per user using composite key in `usuarios_online` table: usuario_id, socket_id), visual green dot indicators for online status, automatic removal of disconnected sockets while preserving online state for remaining active tabs, broadcast notifications of status changes to all connected users, and cyclic distribution algorithm that maintains last assigned index for fair rotation. System prevents conversation loss by creating unassigned conversations when no attendants are online.
    - **Categorized Message Templates:** Message templates organized into 'Geral', 'Follow-up', and 'Cobrança' categories with visual distinctions, autocomplete previews, and form icons.
    - **WhatsApp Business API Templates System:** Complete system for sending approved WhatsApp Business templates with manual variable control, synchronization from WABA, database storage with variable detection, category-grouped modal interface, dynamic form generation with intelligent suggestions, real-time preview, special chat visualization, and API-compliant payload structure. Includes a phone number blocking system.
    - **WhatsApp Business Calling API:** Complete VoIP calling system with full WebRTC implementation for outgoing calls. Features visual modal interface, real-time status updates via Socket.IO, automatic call duration tracking, comprehensive call history display, webhook integration for incoming call events, and WebRTC audio processing using `@roamhq/wrtc` for peer-to-peer audio connection, SDP exchange, ICE candidate handling, and STUN server configuration.
- **Goals and Rewards System:** Comprehensive goal management system for sales targets. Features a director-only dashboard (📊 Acompanhamento de Metas) displaying consolidated progress for all active goals, including individual participant tracking, bonus achievement status, commission doubling indicators, progress bars, ranking positions, and days remaining. The dashboard is automatically hidden from non-director users via role-based interface permissions.
- **Commissions System:** Comprehensive commission management with calculation based on **net profit** (gross profit minus card fees). The system automatically fetches card fee totals and displays a clear breakdown showing: Gross Profit (Revenue - Costs), Card Fees, and Net Profit. Commissions for sellers/supervisors are calculated exclusively on net profit, ensuring they don't earn commission on card processing fees. Features organized display by salesperson, detailed breakdown of partial payments, intelligent navigation to associated sales, and accurate status tracking (liquidation status and zero balance).
- **Expense Analysis Dashboard:** Visual dashboard for expense tracking.
- **Client Assignment System:** Hierarchical client assignment with access control.
- **Supplier Management:** Comprehensive supplier system with service type selection and commission tracking.
- **Data Validation & Normalization:** Automatic normalization and validation of payment methods.
- **Visual Chart of Accounts Selector:** Modern modal interface for selecting chart of accounts categories with hierarchical tree structure, search, colored icons, and tab-based navigation.
- **Chart of Accounts Repasse Field:** Categories can be marked as "Repasse" (pass-through) to exclude them from financial result calculations. When a category has `repasse=true`, it and all its subcategories are excluded from DRE profit/loss calculations, ensuring that pass-through transactions don't affect the company's financial results. The recursive calculation function respects the repasse flag at all hierarchy levels.
- **Landing Page SaaS:** Professional landing page for selling the system as SaaS, featuring a hero section, feature showcase, pricing, contact form with lead capture, and smooth scroll navigation.
- **AI Chatbot Widget:** Intelligent chatbot on the landing page powered by OpenAI GPT-4o-mini, providing knowledge base access, conversation history, typing indicators, and smart CTAs.
- **Reservations Calendar:** Intelligent reservation management system with a 3-tab interface, task management, hierarchical access control, urgent task notifications, and automatic task generation and assignment.
- **Reservation Audit System:** Comprehensive audit control system allowing directors to lock reservations, making them read-only for sellers. Tracks audit history and displays a visual "🔒 AUDITADA" badge. All item-related modifications are restricted for audited reservations.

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
- `@roamhq/wrtc`: WebRTC implementation for Node.js (used for WhatsApp Business Calling API).

**System Dependencies:**
- `ffmpeg`: Audio/video processing for OGG to MP3 conversion in WhatsApp audio messages.

**Frontend Libraries (CDN):**
- `flatpickr`: Date picker for forms.
- `Chart.js`: Data visualization library.
- `socket.io-client`: Socket.IO client library.

## Future Improvements

**WhatsApp Media Cache System:**
- Consider implementing cache retention policy (age-based cleanup) to prevent disk exhaustion in `/tmp/whatsapp_media`
- Add concurrency control (per-mediaId locks) to prevent redundant downloads when multiple webhooks arrive simultaneously
- Implement disk usage monitoring and alerts
- Add unit/integration tests covering mime-type normalization to guard future regressions

**Database:**
- PostgreSQL database (connection via `DATABASE_URL` environment variable).

**Key Integration Points:**
- PDF generation for sales documents.
- WhatsApp Business API (via Meta Cloud API webhook, WABA ID `1235510418335411`, Phone Number ID `837596492770358`).
- OpenAI GPT-4o-mini (via `OPENAI_API_KEY` environment variable).