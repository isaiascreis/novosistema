# Overview

This ERP system is a full-stack web application designed for travel agencies, primarily focusing on a Sales Module. It manages the entire sales lifecycle, including client, supplier, and passenger management, multi-item sales, installment payments, and document generation. The system aims to streamline travel sales operations, enhancing efficiency and accuracy for travel agencies, with a market potential to revolutionize how small to medium-sized travel businesses manage their sales and financial processes.

# User Preferences

Preferred communication style: Simple, everyday language.

# System Architecture

## Frontend Architecture

**Technology Stack:** Vanilla JavaScript with server-side rendering, utilizing native DOM manipulation and the Fetch API. It implements a Single-Page Application (SPA) pattern with tab-based navigation and a responsive design featuring a gradient purple theme. The choice of vanilla JS prioritizes a lightweight application and reduced complexity.

## Backend Architecture

**Technology Stack:** Node.js with Express.js, employing a RESTful API design. It features modular route organization, PostgreSQL database interaction via the `pg` driver, environment-based configuration with `dotenv`, and input validation using `express-validator`.

**Sale Numbering:** Sales are numbered sequentially starting from VND-800 (continuation from previous system that went up to 799). Format: VND-XXX where XXX increments from 800.

**Key Design Decisions:**
- **Transaction Management:** Critical operations use database transactions for data consistency.
- **Automated Calculations:** Sales totals, markup, fees, and discounts are calculated automatically.
- **Financial Integration:** Automatically generates accounts receivable and payable based on the sales workflow and liquidation scenarios.
- **Liquidation Scenarios:** Three payment flows per item: Via Agência, Direto, and Misto.
- **Zero-Value Preservation:** All numeric inputs handle legitimate zero values (0%, 0.00).
- **Status Workflow:** Implements a state machine for the sales lifecycle (Quotation → Proposal Sent → Order → Confirmed → In Travel → Completed → Canceled/Refunded).
- **Authentication:** CPF-based login with Argon2id hashing, express-session stored in PostgreSQL, account lockout, first-access password setup, and HttpOnly/SameSite cookies.
- **User Management:** Three role levels (Vendedor, Supervisor, Diretor) with commission management per role. **Permissions System:** Hierarchical role-based access control (RBAC) where Diretor sees all data, Supervisor sees own + team data, Vendedor sees only own data. Implemented via `aplicarFiltroHierarquico()` middleware functions. Frontend hides Financeiro/Relatórios tabs for non-Diretor users. Supervisor hierarchy managed via `supervisor_id` field (Vendedor → Supervisor). **Commission Structure:** Cargo is unique per user, but multiple commission rates can be defined (e.g., Supervisor receives commission when selling as Vendedor + commission from team sales).
- **Contract Generation:** Dedicated page and server-side PDF generation using PDFKit, with print-optimized CSS for A4 format. **Layout Structure:** Card-based design optimized for readability by lay clients. Each service displays in a clean card with header (localizador badge + status badge) and two-column body: service details (left, 1.5fr) with structured info boxes for flights/hotels, and consolidated passenger list (right, 1fr) with individual passenger cards. Multi-leg flights show each leg in separated boxes with clear airport codes (24px bold), labeled schedules, and class/baggage info. No passenger duplication across services. **Financial Transactions Section:** Displays all financial transactions from `contas_receber` and `contas_pagar` tables in unified table format with columns: Type (Cliente→Agência, etc), Description, Due Date, Amount (+green for receivables, -red for payables), and Status (color-coded: green=paid/received, yellow=pending, red=overdue). Informative transactions show special yellow badge. **Status Logic:** Paid status checks for `status='liquidado'/'pago'/'recebido'` OR filled `data_recebimento`/`data_pagamento`; pending status distinguishes between pending (future) and overdue (past due date) only when not paid. Contract endpoint `/api/vendas/:id/contrato` returns `lancamentosReceber` and `lancamentosPagar` arrays. **Date Display Fix:** Contract dates are formatted without timezone conversion to prevent off-by-one errors - ISO dates (YYYY-MM-DD) are manually parsed to DD/MM/YYYY without UTC interpretation, ensuring dates match exactly between ERP panel and contract. Nights calculation uses timezone-safe local date parsing with fallback to campos.noites. **Non-Refundable Tariff Warning:** Sales can be marked with non-refundable tariffs (`tarifa_reembolsavel` field: 'reembolsavel' or 'nao_reembolsavel'). When set to 'nao_reembolsavel', contracts display a prominent red warning banner stating "Serviços reservados não possuem tarifas com possibilidade de alterações ou cancelamentos, por se tratar de tarifas promocionais."
- **DRE Report System:** Hierarchical revenue and expense categories with aggregated values, supporting period selection and net profit calculation. **Financial Accounting Rules:** (1) Informative transactions (tipo='informativo', e.g., Cliente → Fornecedor direct payments) are excluded from DRE as they represent pass-through money that doesn't belong to the agency; (2) Commission receipts (tipo='comissao', tipo_origem='fornecedor_agencia') are recognized as agency revenue in the DRE.
- **Item Deletion System:** Transactional delete for sale items with automatic recalculation of sale totals.
- **Item Reordering System:** Drag-and-drop interface for reordering sale items with real-time persistence. Items stored with `ordem` field, automatically sorted in ERP panel and contracts. Frontend uses native HTML5 drag events with visual feedback (opacity, drag handle ⋮⋮). Backend endpoint PUT /api/vendas/:id/itens/reordenar saves order atomically. New items auto-assigned next ordem value.
- **Passenger Management:** Consolidated passenger logic for contracts, aggregating unique passengers from sale-level and item-level associations.
- **User List Robustness:** Defensive null checks when rendering user cargos to prevent crashes when cargo fields are null/undefined.
- **Bank Statement Enhancement:** Full-page interactive bank statement (not modal) with reconciliation system. Features include: (1) Dedicated page navigation from bank accounts list; (2) View linked sales from transactions with quick navigation; (3) Edit/delete transaction buttons (disabled for reconciled items); (4) Reconciliation toggle - once reconciled (campo `conciliado` nas tabelas contas_receber/contas_pagar), transactions are locked from editing/deletion to ensure audit integrity; (5) Visual indicators for reconciled status with green badges; (6) Clean layout with readable font sizes, summary cards (saldo inicial, saldo atual, variação), and clear action buttons; (7) Real-time reload after conciliar/desconciliar/edit/delete actions.
- **Company Settings:** Centralized configuration page for company details (razão social, CNPJ, telefone, email, endereço, logomarca) that dynamically populate contract headers and documents.
- **Edit Reservation:** Modal-based editing of sales with proper null handling using nullish coalescing operator (??) to distinguish null (empty) from zero (valid value) in numeric fields; date fields formatted correctly for HTML5 date inputs.
- **Form Reset Safety:** Implemented `resetarFormularioSeguro()` helper function to prevent "Cannot read properties of null" errors when reopening forms after submission. All form resets (venda, cliente, fornecedor, passageiro, usuario, reserva) use this defensive wrapper with proper null checks.
- **Contract Typography:** Standardized heading hierarchy for professional institutional appearance - H1 (22px) for main contract title "CONTRATO DE VIAGEM", H2 (18px uppercase) for main sections (DADOS DO CLIENTE, PASSAGEIROS, SERVIÇOS CONTRATADOS, LANÇAMENTOS FINANCEIROS, CLÁUSULAS E CONDIÇÕES GERAIS), H3 (15px) for clause topics. Consistent letter-spacing and margins create clean visual hierarchy. Same scale maintained in both screen and print stylesheets. **Clauses Ordering:** Clauses display chronologically by creation date (created_at ASC, id ASC) instead of alphabetically. **Passenger Age Display:** Contract passenger table includes age column with visual icons (👶 0-2 years, 🧒 3-11 years, 👤 12+ years).
- **Cancel Sale System:** Modal-based cancellation workflow with two preservation options: preserve financial transactions for audit or delete all related contas_receber/contas_pagar. Endpoint POST /api/vendas/:id/cancelar requires authentication (requireAuth), creates status history record with optional cancellation reason, and logs the acting user. Status changes to 'cancelada' (lowercase). **Report Filtering:** Cancelled sales (status='cancelada') are automatically excluded from operational reports and widgets (próximas viagens, próximos retornos, ranking-vendedores) but remain in database for audit history. Can be included via query parameter incluir_canceladas=true.
- **Sales List Filters:** Advanced filtering system for sales list with fields: número da reserva (accepts #000, 000, VND-000 formats), cliente name, vendedor, data embarque, data retorno, and fornecedor. Frontend normalizes input (strips # and whitespace), backend uses ILIKE with wildcards for partial/case-insensitive matching. Modular code organization with separate functions: carregarVendas(filtros), renderizarListaVendas(), aplicarFiltrosVendas(), limparFiltrosVendas(), carregarFiltrosVendas(). **Number Display:** Reservation numbers display in simplified #000 format (extracts digits from VND-XXX) consistently across dashboard and sales list. **SQL Query Fix:** Fixed WHERE clause construction for Diretor role - when hierarchical filter returns empty string, ensures query always has WHERE clause (defaults to WHERE 1=1) to prevent SQL syntax errors when applying additional filters.
- **Database Deletion Safety:** All deletion endpoints properly handle foreign key constraints. **Cancel Sale:** Deletes venda_comissoes before contas_receber/contas_pagar to prevent FK violations. **Delete Contas Pagar:** Removes dependent venda_comissoes first, then deletes conta_pagar within transaction. **Delete Commission:** Deletes commission first, only removes conta_pagar if no other commissions reference it. All operations wrapped in transactions with proper rollback on error and detailed diagnostic logging.
- **Commission Pending Modal:** Enhanced modal displaying pending commissions with navigation functionality. **Features:** (1) Each commission card shows beneficiary name, cargo badge (Vendedor/Supervisor/Diretor with color coding), sale number, commission value, and payment forecast date; (2) Action buttons: "Ver Reserva" navigates to the linked sale detail, "Ver Contas a Pagar" navigates to payables tab and highlights the related payment with scroll and temporary yellow background; (3) Organized layout with separated sections and border divider for action buttons; (4) Contas a Pagar table includes `data-conta-pagar-id` attribute for programmatic highlighting and scroll navigation.
- **Person Search Filters:** Pessoas page includes three search filters (Nome, CPF/CNPJ, Telefone) with intelligent normalization. **Implementation:** Frontend sanitizes user input, backend uses REGEXP_REPLACE to strip punctuation from database values before ILIKE comparison, enabling searches like "12345678900" to match stored "123.456.789-00". All filters support partial matching and are case-insensitive.

## Data Storage

**Database:** PostgreSQL, accessed via the `pg` driver with connection pooling. The schema is normalized and relational, supporting complex travel sales scenarios. Core tables include `clientes`, `passageiros`, `fornecedores`, `usuarios` (employee management), `usuario_cargos` (multi-role support), `vendas`, `venda_itens` (with liquidation configuration), `venda_passageiros`, `venda_status_historico`, `venda_pagamentos`, `formas_pagamento`, `parcelas`, `documentos`, `contas_receber`, `contas_pagar`, `venda_comissoes` (commission management), `contas_bancarias` (bank accounts), `categorias_plano_contas` (hierarchical chart of accounts), and `configuracoes_empresa` (company settings for contracts).

# External Dependencies

**Third-Party NPM Packages:**
- `express` - Web application framework.
- `pg` - PostgreSQL client for Node.js.
- `cors` - Cross-Origin Resource Sharing middleware.
- `dotenv` - Environment variable management.
- `express-validator` - Request validation middleware.
- `pdfkit` - PDF document generation library.
- `uuid` - Unique identifier generation.

**Database:**
- PostgreSQL database (connection via `DATABASE_URL` environment variable).

**Key Integration Points:**
- PDF generation for sales documents (quotations, invoices, confirmations).
- A health check endpoint (`/api/health`) for monitoring.