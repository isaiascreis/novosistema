# Overview

This ERP system is a full-stack web application designed for travel agencies, primarily focusing on a Sales Module. It manages the entire sales lifecycle, including client, supplier, and passenger management, multi-item sales, installment payments, and document generation. The system aims to streamline travel sales operations, enhancing efficiency and accuracy for travel agencies. Its market potential lies in revolutionizing how small to medium-sized travel businesses manage their sales and financial processes, offering capabilities like automatic revenue recognition for overpayments, mandatory linking of financial transactions to sales, a dedicated full-screen page for financial entries, and a comprehensive reservation audit system.

# User Preferences

Preferred communication style: Simple, everyday language.

# System Architecture

## Frontend Architecture

**Technology Stack:** Vanilla JavaScript with server-side rendering, native DOM manipulation, and the Fetch API. It implements a Single-Page Application (SPA) pattern with tab-based navigation and a responsive design using Mondial brand colors (royal blue #2563eb and orange #f97316). Complex data entry views utilize dedicated full-screen pages.

## Backend Architecture

**Technology Stack:** Node.js with Express.js, employing a RESTful API design. It features modular route organization, PostgreSQL database interaction via the `pg` driver, environment-based configuration with `dotenv`, and input validation using `express-validator`.

**Key Design Decisions:**
- **Sales Management:** Sequential numbering, automated calculations, three liquidation scenarios per item, and a sales auditing system.
- **Financial Integration:** Automatic generation of accounts receivable and payable, DRE report system, interactive bank statement with reconciliation, cross-entity financial forms, and an automatic REPASSE system. Includes intelligent revenue recognition for supplier overpayments, a card fee system, and automated recurrence for receivables/payables. A Bank Balance Adjustment System allows reconciliation of bank balances with automatic entry generation.
- **Workflow & Status:** Implements a state machine for the sales lifecycle and handles legitimate zero values for numeric inputs.
- **Authentication & Authorization:** CPF-based login with Argon2id hashing, session management, account lockout, hierarchical role-based access control, and active user filtering.
- **Document Generation:** Server-side PDF generation for contracts using PDFKit, with dynamic content and print-optimized CSS. Includes a dedicated "Hotel Thank You Letter" feature with personalized content and print-optimized CSS. Directors can delete agency/supplier contracts even when commissions have been registered, while other roles are blocked from deletion after commission registration.
- **Data Management:** Transactional item deletion and reordering, consolidated passenger logic, and robust deletion safety.
- **User Interface & Experience:** Standardized typography, age display with icons for passengers, comprehensive client/passenger profile views, advanced filtering, dedicated full-screen financial launch page, modern login page, and role-based access control for sensitive dashboards. **Dashboard enhancements include**: (1) Period selector with preset options (Today, This Week, This Month, This Year, All) and custom date range, filtering all metrics; (2) Supplier logos displayed in "Sales by Supplier" section (48x48px with automatic fallback to 🏢 icon); (3) Visual informative banner in weekly goals widget highlighting "META VÁLIDA PARA PACOTES AÉREOS E CRUZEIROS" with orange gradient and airplane/cruise ship icons; (4) **Role-based dashboard filtering with scope=own parameter**: Vendors always see only their own sales, supervisors see their team in normal views but only their own sales in dashboard context (when scope=own is sent), and directors see all data. Backend enforces hierarchical filtering server-side using `aplicarFiltroHierarquico` to prevent data exposure via query parameter manipulation. Custom confirm modals replace native browser dialogs for improved UX (3 clicks → 1 click). (5) **"Vendedor do Mês" Recognition Banner**: Prominent golden gradient banner displaying the top-performing seller of the current month based on net profit (gross profit minus card fees). Features animated crown icon, pulsing effects, and vibrant golden gradient (linear-gradient(135deg, #FFD700 0%, #FFA500 50%, #FF8C00 100%)). Visible to all roles, automatically updates when dashboard loads, displays seller name and formatted profit value, integrates with existing `/api/analytics/lucro-por-vendedor` endpoint.
- **System Robustness:** Defensive null checks, safe form reset functions, clear separation of concerns, robust error handling, array validation, production-grade stability (PostgreSQL connection pool, global error handlers, graceful shutdown), and comprehensive error logging.
- **Financial Projection:** Visualizes daily bank balance evolution with customizable filters and a Chart.js line graph, including Lucro Necessário/Lucro Ideal Analysis.
- **CRM 360° Module (WhatsApp Integration):** Complete customer service module with WhatsApp Business API integration. Features a modern UI with conversation management, real-time updates via Socket.IO, comprehensive filtering, message sending (text, audio, attachments), agent assignment, multi-format audio playback, emoji picker, and comprehensive error logging. Includes an automatic media caching system for all incoming WhatsApp media, converting audio to MP3. Advanced features include transfer history, manual unread marking, automatic profile photo display, configurable auto-assignment, duplicate conversation detection/consolidation, unanswered messages system, multi-line support, and per-user conversation pinning. An Automatic Cyclic Attendant Distribution System assigns new conversations to online attendants using a round-robin approach with real-time status tracking via Socket.IO. **WhatsApp Business API Templates System**: Modern modal interface (`templates-waba.js`) for sending pre-approved WABA templates with modular architecture. Features include: (1) Category-based navigation sidebar with color-coded icons (MARKETING 📢, UTILITY 🔧, etc.), (2) Responsive grid layout displaying template cards with preview text, language tags, and variable counts, (3) Dynamic variable input form that slides in when template requires parameters, with try/catch protection for malformed JSON metadata, (4) Real-time search/filter across all templates, (5) Integration with `/api/whatsapp/enviar-template` endpoint sending conversa_id, template_name, and variaveis array, (6) Automatic conversation refresh after successful send, (7) WhatsApp green gradient theme (#25D366 → #128C7E). The system loads templates grouped by category from the backend, renders cards with 3-line preview truncation, validates against conversaAtiva before opening, and provides success/error feedback via alerts. A WhatsApp Business Calling API for VoIP calls with WebRTC is also included.
- **Goals and Rewards System:** Comprehensive goal management system for sales targets with a director-only dashboard for tracking progress, bonuses, and commissions. **All goal calculations count only audited sales**, ensuring that client/director signatures, commissions, and financial entries are complete before sales contribute to targets. **Enhanced with multi-level escalating bonus system**: Directors can configure unlimited escalating bonus tiers (e.g., R$ 4,000 → R$ 400, R$ 6,000 → R$ 600) and custom rules. The vendor/supervisor dashboard displays a dedicated "🎁 PREMIAÇÕES" (Rewards) section showing all bonus levels with: (1) visual conquest indicators (✅ CONQUISTADO! for achieved, 🎯 PRÓXIMO NÍVEL for pending), (2) clear bonus amounts for each tier, (3) remaining amount needed to reach each level, and (4) a "📋 REGRAS DA META" (Goal Rules) section listing all applicable conditions. Backend automatically processes JSONB bonus data from PostgreSQL and calculates real-time conquest status per tier. **Director dashboard** (`/api/metas/dashboard/diretor`) returns team-level aggregates (`percentual_equipe`, `valor_total_equipe`) for conjunta (team) goals and individual progress with standardized bonificações structure: `comissao_dobrada`, `bonus_fixo`, and `premiacao_folga`. **Goals Tracking Progress View** (`/api/metas/meu-progresso/individual?incluir_todas=true`): Displays comprehensive sales table showing ALL sales (both audited and non-audited) within the selected period for transparency and progress monitoring. The table includes sale ID, date, total value, profit, and status badges (✓ AUDITADA / ⏳ PENDENTE). While the progress table shows all sales for visibility, **goal calculations and bonuses strictly use only audited sales** to maintain integrity.
- **Commissions System:** Manages commissions based on **net profit** (gross profit minus card fees) with detailed breakdowns for sellers/supervisors.
- **Expense Analysis Dashboard:** Visual dashboard for expense tracking.
- **Client Assignment System:** Hierarchical client assignment with access control.
- **Supplier Management:** Comprehensive supplier system with service type selection, commission tracking, and logo upload/display functionality. Supplier logos (PNG/JPG, max 1MB) are displayed at 48x48px in the sales items tab with automatic fallback to 🏢 icon when unavailable.
- **Data Validation & Normalization:** Automatic normalization and validation of payment methods.
- **Visual Chart of Accounts Selector:** Modern modal interface for selecting chart of accounts categories with hierarchical tree structure, search, and colored icons.
- **Chart of Accounts Repasse Field:** Categories can be marked as "Repasse" (pass-through) to exclude them and their subcategories from financial result calculations.
- **Landing Page SaaS:** Professional landing page for selling the system as SaaS, featuring a hero section, feature showcase, pricing, contact form, and smooth scroll navigation.
- **AI Chatbot Widget:** Intelligent chatbot on the landing page powered by OpenAI GPT-4o-mini, providing knowledge base access, conversation history, and smart CTAs.
- **Reservations Calendar:** Intelligent reservation management system with a 3-tab interface, task management, hierarchical access control, urgent task notifications, and automatic task generation and assignment.
- **Reservation Audit System:** Comprehensive audit control system allowing directors to lock reservations, making them read-only for sellers, tracking audit history, and displaying a "🔒 AUDITADA" badge.
- **Digital Signature System (Lei nº 14.063/2020 Compliant):** Advanced electronic signature system for travel contracts with full legal compliance for Brazilian law. Features a dual-signature workflow (client + director), unique token-based access, mobile-friendly signature capture, document/selfie upload for biometric verification, and server-side metadata capture. **Signed PDFs integrate with existing contract template** (via `/documentos/gerar/:tipo`), containing: (1) complete contract details (items, pricing, client info), (2) digital signature page with client and director signatures including timestamps and metadata, (3) identification documents page with RG/CNH/selfie - images (JPG/PNG) are embedded directly, PDFs are referenced textually with validation notes, and (4) legal validation page with Lei 14.063/2020 compliance statement and SHA-256 hash. Includes a director-only dashboard with real-time notifications and an automatic notification system.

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
- `@roamhq/wrtc`: WebRTC implementation for Node.js.

**System Dependencies:**
- `ffmpeg`: Audio/video processing for OGG to MP3 conversion.

**Frontend Libraries (CDN):**
- `flatpickr`: Date picker for forms.
- `Chart.js`: Data visualization library.
- `socket.io-client`: Socket.IO client library.

**Key Integration Points:**
- PDF generation for sales documents.
- WhatsApp Business API (via Meta Cloud API webhook, WABA ID `1235510418335411`, Phone Number ID `837596492770358`).
- OpenAI GPT-4o-mini (via `OPENAI_API_KEY` environment variable).