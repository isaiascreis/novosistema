# Overview

This ERP system is a full-stack web application designed for travel agencies, primarily focusing on a Sales Module. It manages the entire sales lifecycle, including client, supplier, and passenger management, multi-item sales, installment payments, and document generation. The system aims to streamline travel sales operations, enhancing efficiency and accuracy for travel agencies, with a market potential to revolutionize how small to medium-sized travel businesses manage their sales and financial processes.

# User Preferences

Preferred communication style: Simple, everyday language.

# System Architecture

## Frontend Architecture

**Technology Stack:** Vanilla JavaScript with server-side rendering, utilizing native DOM manipulation and the Fetch API. It implements a Single-Page Application (SPA) pattern with tab-based navigation and a responsive design featuring a gradient purple theme.

## Backend Architecture

**Technology Stack:** Node.js with Express.js, employing a RESTful API design. It features modular route organization, PostgreSQL database interaction via the `pg` driver, environment-based configuration with `dotenv`, and input validation using `express-validator`.

**Key Design Decisions:**
- **Sales Management:** Sequential sales numbering (VND-800 onwards), automated calculations (totals, markup, fees, discounts), and three liquidation scenarios per item (Via Agência, Direto, Misto).
- **Financial Integration:** Automatic generation of accounts receivable and payable, DRE report system with hierarchical categories, and a full-page interactive bank statement with reconciliation features.
- **Workflow & Status:** Implements a state machine for the sales lifecycle (Quotation → ... → Canceled/Refunded) and handles legitimate zero values for numeric inputs.
- **Authentication & Authorization:** CPF-based login with Argon2id hashing, session management in PostgreSQL, account lockout, and hierarchical role-based access control (Vendedor, Supervisor, Diretor) with commission management.
- **Document Generation:** Server-side PDF generation for contracts using PDFKit, with a card-based design, print-optimized CSS, and dynamic content population from company settings. Includes non-refundable tariff warnings and specific date formatting.
- **Data Management:** Transactional item deletion and reordering (drag-and-drop), consolidated passenger logic for contracts, and robust deletion safety with foreign key constraint handling.
- **User Interface & Experience:** Standardized typography for contracts, age display with icons for passengers, comprehensive client/passenger profile views, and advanced filtering for sales and people lists.
- **System Robustness:** Defensive null checks in UI rendering, safe form reset functions, and clear separation of concerns for transaction editing contexts.
- **Chart of Accounts Assignment:** Payment/receipt recording modals include "Plano de Contas" dropdown for categorizing financial transactions. PATCH endpoints `/financeiro/contas-receber/:id/recebimento` and `/financeiro/contas-pagar/:id/pagamento` accept optional `categoria_id` parameter with conditional SQL updates for security. Modals load categories, display current assignment (código + descrição), and allow selection/modification during payment registration. Field is optional for backwards compatibility.
- **Cross-Entity Financial Forms:** Contas a Receber accepts both clients (pessoa_id) and suppliers (fornecedor_id), while Contas a Pagar accepts both suppliers (fornecedor_id) and clients (pessoa_id). Forms use dynamic search inputs with real-time filtering, replacing static dropdowns. Backend uses entity prefix system (P=pessoa, F=fornecedor) for flexible selection. GET endpoints include LEFT JOINs for cross-entity data (fornecedor_nome in contas_receber, pessoa_nome in contas_pagar). Edit functions properly populate cross-entity data and submit via PUT with correct entity IDs.
- **Automatic REPASSE System:** When creating "Cliente → Fornecedor" transactions, the system automatically creates liquidated payables (contas_pagar) with tipo_origem='repasse_cliente_fornecedor', status='liquidado', and saldo_em_aberto=0. Description is prefixed with "REPASSE:" and includes explanatory observation. These are displayed as "REPASSE Cliente → Fornecedor" in listings and correctly included in financial calculations, reflecting the actual cash flow where the client paid the supplier directly but the agency still owes the supplier.
- **Financial Projection (Cash Flow):** Strategic tool for visualizing daily bank balance evolution. Features include: customizable period filters (7, 15, 30, 60 days, or custom range), multi-account selection, toggle for pending/settled transactions, Chart.js line graph showing balance progression with visual alerts for negative balances (red points), detailed daily breakdown table with grouped entries/exits, automatic calculation (Daily Balance = Previous Balance + Entries - Exits), summary metrics (initial balance, total entries/exits, projected final balance), and prominent alerts when projected balance goes negative to help prevent liquidity issues.
- **Dedicated Transaction Detail View:** Replaced modal-based editing with a full-screen dedicated page for viewing and editing financial transactions (contas a receber/pagar). The new view provides comprehensive transaction management with five organized sections: (1) Main Info - displays status badges, title, description, and key dates; (2) Details & Classification - includes value fields with automatic total calculation, entity selection (client/supplier), chart of accounts, and bank account assignment; (3) Attachments - prepared structure for document uploads and gallery view; (4) Actions - provides buttons for save, mark as settled, print receipt, clone, and delete operations; (5) Change History - displays a visual timeline of all transaction modifications with user attribution and timestamps. Access via `abrirDetalhesLancamento(tipo, id)` function from lists and bank statement views. Legacy modal functions (`editarContaReceber/editarContaPagar`) completely removed.
- **Dedicated Client Profile View:** Replaced modal-based client profile with a full-screen dedicated page for comprehensive client information display. The page is organized into four main sections: (1) Dados Cadastrais - displays all registration data including name, CPF/CNPJ, email, phone, age, and client since date; (2) Próximas Viagens - shows upcoming trips with status badges, dates, and total values, clickable to navigate to sale details; (3) Histórico de Reservas - displays historical reservations with role indicators (PAGANTE/PASSAGEIRO) and quick access to sales; (4) Passageiros Frequentes - lists frequently traveling passengers linked to the client with trip counts. Access via `verPerfilPessoa(pessoaId)` function from client list "Ver Perfil" button, with "Voltar" button to return to client list. Follows system-wide pattern of avoiding modals for complex data views.
- **Recurring Transactions (Lançamentos Recorrentes):** Transaction creation supports automated recurrence for both receivables and payables. UI includes checkbox toggle to enable recurrence with options for Daily (📅 Diário), Weekly (📅 Semanal), Monthly (📅 Mensal), or Custom (⚙️ Personalizado) intervals. Users specify number of repetitions (max 120) and custom interval in days for personalized schedules. Backend POST endpoints for `/financeiro/contas-receber` and `/financeiro/contas-pagar` accept `recorrente` object with `tipo`, `repeticoes`, and optional `intervalo_dias`. System generates multiple linked transactions with unique group ID (`grupo_recorrencia`), numbered parcels (`numero_parcela_recorrencia`), and total count (`total_parcelas_recorrencia`). Descriptions automatically suffixed with "(n/total)" notation. Calculation logic: diario=+1 day, semanal=+7 days, mensal=+1 month, personalizado=+N days. Returns success message with count of created transactions and group identifier.
- **Sales Audit System:** Directors can audit sales via POST `/vendas/:id/auditar` endpoint, locking them from further edits. Once audited (auditada=true), sales display "🔒 AUDITADA" badge in header and all edit/cancel/delete actions are hidden from UI. PUT `/vendas/:id` endpoint validates audit status in transaction, returning 403 error if attempting to modify audited sales. Frontend controls button visibility based on both audit status and user role (only directors see "AUDITAR" button). Audit metadata (auditada_por_id, auditada_em) tracks who performed the audit and when. Provides immutable record of approved sales for compliance and financial reconciliation.
- **Liquidação Modal System:** Financial transaction settlement uses dedicated "LIQUIDAÇÃO" modal instead of inline controls. Modal supports both total and partial liquidation with options for payment method, bank account selection, date, and observations. Partial liquidation automatically creates a second installment (labeled "2/2") with the remaining balance, maintaining the original transaction details and categorization. The system handles both receivables and payables through unified interface, updating transaction status (liquidado/parcial) and zero-ing saldo_em_aberto for completed payments.
- **Financial Projection Filtering:** Cash flow projection (GET `/financeiro/projecao`) displays only actual bank movements by filtering transactions with conta_bancaria_id IS NOT NULL. Excludes REPASSE transactions (tipo_origem='repasse_cliente_fornecedor') from projections as they represent client-to-supplier direct payments without agency cash involvement. Canceled transactions (status='cancelado') are automatically excluded when both pending and settled filters are active. Multi-account selection properly filters transactions using parameterized queries for security. This ensures projection accuracy reflects only real money flow through selected bank accounts.
- **Lucro Necessário/Lucro Ideal Analysis:** Financial projection automatically calculates and displays required profit margin. When total expenses exceed available funds (initial balance + income), displays "💰 Lucro Necessário" card showing exact amount needed to cover all costs and maintain positive cash flow. When income exceeds expenses, displays "✨ Lucro Ideal" card showing potential profit if all projected revenues materialize. Calculation: Saldo Disponível = Saldo Inicial + Total Entradas; if (Disponível - Saídas < 0) then Lucro Necessário = |diferença|; else Lucro Ideal = diferença. Provides strategic insight for sales planning and financial decision-making.
- **Commission Tracking Improvements:** Pending commissions widget (GET `/widgets/comissoes-pendentes`) now correctly filters only truly pending commissions using status IN ('pendente', 'parcial') instead of != 'liquidado'. This prevents paid, settled, or canceled commissions from appearing in pending list. Both the widget summary counter and detailed modal display accurate pending commission amounts. Ensures dashboard reliability and prevents confusion about actual outstanding commission obligations.
- **Real-time Notification Updates:** All financial operations (create/edit receivables/payables, register payment/receipt, mark as settled, delete transaction) automatically refresh notification widgets via carregarWidgets() calls. Widget updates execute immediately after successful operations, ensuring dashboard counters for overdue accounts, upcoming trips, pending commissions, and alerts display current data without manual refresh or 60-second interval wait.

## Data Storage

**Database:** PostgreSQL, accessed via the `pg` driver with connection pooling. The schema is normalized and relational, supporting complex travel sales scenarios. Core tables manage clients, passengers, suppliers, users (with multi-role and commission support), sales, sale items, payments, documents, accounts receivable/payable, bank accounts, hierarchical chart of accounts, and company configurations.

# External Dependencies

**Third-Party NPM Packages:**
- `express`: Web application framework.
- `pg`: PostgreSQL client for Node.js.
- `cors`: Cross-Origin Resource Sharing middleware.
- `dotenv`: Environment variable management.
- `express-validator`: Request validation middleware.
- `pdfkit`: PDF document generation library.
- `uuid`: Unique identifier generation.

**Frontend Libraries (CDN):**
- `flatpickr`: Date picker for forms.
- `Chart.js`: Data visualization library for financial projection graphs.

**Database:**
- PostgreSQL database (connection via `DATABASE_URL` environment variable).

**Key Integration Points:**
- PDF generation for sales documents.
- A health check endpoint (`/api/health`) for monitoring.