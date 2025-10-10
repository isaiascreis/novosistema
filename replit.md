# Overview

This ERP system is tailored for travel agencies, primarily focusing on the "Módulo de Vendas" (Sales Module). It manages the entire sales lifecycle, encompassing client and supplier management, passenger details, payment processing, and document generation. The system is a full-stack web application designed to handle travel package sales, including multi-item sales, passenger assignments, installment payments, and PDF document creation. Its business vision is to streamline travel sales operations, enhancing efficiency and accuracy for travel agencies.

**Recent Additions (October 2025):**
- **Item Deletion System (Oct 10, 2025):** Added DELETE endpoint `/api/vendas/itens/:id` for removing items from sales with automatic recalculation of sale totals. Frontend includes "Excluir" button in Items tab with confirmation dialog. Backend implements transactional delete with integrity: removes item, recalculates subtotal/markup/total_venda, and updates parent sale atomically. Contract generation endpoint structure changed to flat response format (direct spread of venda fields instead of nested object) for improved frontend compatibility.
- **Passenger Data Integrity Verification (Oct 10, 2025):** Comprehensive system audit confirmed all passenger handling is working correctly. GET `/api/vendas/:id` returns passengers from `venda_pessoas` table with proper document info. GET `/api/vendas/:id/contrato` includes passengers in contract data. PDF generation (GET `/api/vendas/:id/contrato/pdf`) implements intelligent fallback: uses item-specific `passageiros_vinculados` when available, otherwise includes all sale passengers. Database verification shows all active sales have properly associated passengers in `venda_pessoas` table. System integrity confirmed.
- **DRE Report System (Oct 9, 2025):** New "Relatórios" menu with DRE (Demonstração do Resultado do Exercício - Income Statement) report. Displays hierarchical revenue and expense categories with aggregated values. Backend endpoint GET `/api/dre` aggregates contas_receber (status='liquidado') as revenues and contas_pagar (status='liquidado') as expenses, with recursive calculation of totals by category hierarchy. Frontend features period selection (current month, current year, custom date range), hierarchical rendering with automatic indentation based on depth, and real-time calculation of net profit (revenues - expenses). Rendering logic uses parent-child relationships (categoria_pai_id) with depth-based styling, supporting unlimited nesting levels.
- **Authentication System (Oct 3, 2025):** Complete user authentication with CPF-based login and secure password management. Backend uses Argon2id hashing (64MB memory, parallelism 2, timeCost 3) with express-session stored in PostgreSQL. Security features: automatic account lockout after 5 failed attempts (30-minute timeout), first-access password setup flow, password change functionality, and HttpOnly/SameSite cookies for CSRF protection. Frontend includes dedicated login page (`/login.html`), first-access page (`/first-access.html`), and password change page (`/change-password.html`). SPA protected with automatic session verification and redirect to login if unauthenticated. User info (name, role) displayed in sidebar with logout button. New database fields: senha_hash, ultimo_login_at, tentativas_login, bloqueado_at, precisa_redefinir_senha. Authentication endpoints: POST `/api/auth/login`, POST `/api/auth/logout`, GET `/api/auth/me`, POST `/api/auth/first-access`, POST `/api/auth/change-password`.
- **Contract Generation System (Oct 3, 2025):** Complete restructuring of contract generation with dedicated page architecture. Eliminates modal-based printing issues with `/contrato.html` standalone page. New endpoints: GET `/api/vendas/:id/contrato` (aggregates venda, passageiros, itens, cláusulas) and GET `/api/vendas/:id/contrato/pdf` (server-side PDF generation using PDFKit). Print-optimized CSS for A4 format with no display/visibility hacks. Contracts now open in new tab for reliable printing and PDF download.
- **User Management System (Oct 1, 2025):** New "Usuários" menu in CADASTROS for managing employees with three role levels: Vendedor, Supervisor, and Diretor. Includes user registration with CPF, email, phone, and default commission rates. Commissions now reference usuarios instead of generic pessoas for better employee tracking.
- **Multi-Role Employee System (Oct 1, 2025):** Employees can now hold multiple roles simultaneously (e.g., Laís as both Supervisor and Vendedor). Implemented via `usuario_cargos` relational table with individual commission rates per role. Each commission entry in a sale tracks which role earned it, enabling multiple commissions to the same employee in a single sale for different roles.
- **Commission Management System (Oct 1, 2025):** New "Comissões" tab in sales details for managing commissions to employees based on their roles. Supports both fixed value and percentage-based commissions with automatic calculation. Commissions are automatically recorded in contas_pagar for integrated financial tracking and now use the usuarios table for beneficiary selection. Commission creation UI displays all roles for selected employee.
- **Simplified Item Management (Oct 1, 2025):** Removed "Forma de Liquidação" fields from item/service modals. Financial control is now fully manual via "+ Novo Lançamento" button in the Financial tab. Items always default to `forma_liquidacao: 'via_agencia'` in the backend.
- **Payment Posting System (Oct 1, 2025):** Individual payment recording with method-specific metadata (PIX: chave/e2e/banco, Cartão: bandeira/nsu/mdr, Boleto: código/banco), JSONB storage for flexibility, and duplicate-posting protection. Updates existing financial entries rather than creating new ones.
- **Manual Financial Entries (Oct 1, 2025):** Financial entries (contas_receber/contas_pagar) are NOT created automatically when a sale is confirmed. They must be created manually by the user via "+ Novo Lançamento" button.
- **UI Redesign (Oct 1, 2025):** Sale details now open as a full page instead of modal. Modal system is reserved only for auxiliary actions (create financial entries, post payments, add items/passengers).
- **Multi-Service Supplier System (Oct 1, 2025):** Suppliers can now belong to multiple service types (Aéreo, Hotel, Transfer, Pacote, Ingresso, Seguro Viagem, Taxa) with optional service-specific commission rates. Item modals filter suppliers to show only those that provide the selected service type.
- **Bank Account Management (Oct 1, 2025):** Financial module with bank account cards displaying current balance and transaction history. Account statements (extrato) show daily summaries with chronological transactions. Balance calculation uses status='liquidado' for settled transactions.
- **Chart of Accounts/DRE (Oct 1, 2025):** Hierarchical categorias_plano_contas with automatic level calculation. Supports unlimited nesting with validations preventing self-parenting and circular dependencies. Recursive level updates maintain hierarchy integrity when categories are moved. Pre-populated with tourism industry revenue and expense categories.

# User Preferences

Preferred communication style: Simple, everyday language.

# System Architecture

## Frontend Architecture

**Technology Stack:** Vanilla JavaScript with server-side rendering, utilizing native DOM manipulation and the Fetch API. It implements a Single-Page Application (SPA) pattern with tab-based navigation and a responsive design featuring a gradient purple theme. The choice of vanilla JS prioritizes a lightweight application and reduced complexity.

## Backend Architecture

**Technology Stack:** Node.js with Express.js, employing a RESTful API design. It features modular route organization, PostgreSQL database interaction via the `pg` driver, environment-based configuration with `dotenv`, and input validation using `express-validator`.

**API Structure:** The API includes endpoints for `clientes`, `vendas`, `fornecedores`, `passageiros`, `pagamentos`, `documentos`, `contas-bancarias`, `categorias-plano-contas`, `dre`, and `health`.

**Payment Posting Endpoints:**
- `PATCH /api/vendas/contas-receber/:id/pagamento` - Record receipt with payment method metadata
- `PATCH /api/vendas/contas-pagar/:id/pagamento` - Record payment with payment method metadata
- Both endpoints validate existing status to prevent duplicate posting
- Support for PIX, Cartão, Boleto, Dinheiro, Transferência, and Outro payment methods

**Commission Management Endpoints:**
- `GET /api/vendas/:vendaId/comissoes` - List all commissions for a sale
- `POST /api/vendas/:vendaId/comissoes` - Create commission and auto-generate contas_pagar entry
- `PUT /api/vendas/comissoes/:id` - Update commission and sync with contas_pagar
- `DELETE /api/vendas/comissoes/:id` - Delete commission and remove contas_pagar entry
- All operations use database transactions for data consistency

**Chart of Accounts Endpoints:**
- `GET /api/categorias-plano-contas` - List all account categories with hierarchical structure
- `POST /api/categorias-plano-contas` - Create new category with automatic level calculation
- `PUT /api/categorias-plano-contas/:id` - Update category with cycle prevention and recursive level updates
- `DELETE /api/categorias-plano-contas/:id` - Soft delete (deactivate) category
- Validations: self-parenting prevention, circular dependency detection, automatic child level recalculation

**DRE Report Endpoints:**
- `GET /api/dre` - Generate income statement report with hierarchical categories and aggregated values
- Query parameters: `periodo` (mes/ano/personalizado), `dataInicio`, `dataFim` (for personalizado period)
- Returns: revenues (contas_receber with status='liquidado'), expenses (contas_pagar with status='liquidado'), totals, and net profit
- Recursive calculation of category totals includes all descendant categories
- Note: System uses unified status='liquidado' for all settled transactions (both revenues and expenses)

**Contract Generation Endpoints:**
- `GET /api/vendas/:id/contrato` - Aggregates sale, passengers, items, and active contract clauses into single JSON
- `GET /api/vendas/:id/contrato/pdf` - Server-side PDF generation using PDFKit with logo, structured sections, and clauses
- Dedicated `/contrato.html` page - Standalone contract viewer with print-optimized A4 CSS and PDF download

**Key Design Decisions:**
- **Transaction Management:** Critical operations use database transactions for data consistency.
- **Automated Calculations:** Sales totals, markup, fees, and discounts are calculated automatically.
- **Financial Integration:** Automatically generates accounts receivable and payable based on the sales workflow and liquidation scenarios.
- **Liquidation Scenarios:** Three payment flows per item:
  1. **Via Agência:** Cliente → Agência → Fornecedor (agency intermediates all payments)
  2. **Direto:** Cliente → Fornecedor directly (agency receives commission only)
  3. **Misto:** Split payment (partial via agency, partial direct)
- **Zero-Value Preservation:** All numeric inputs use Number.isNaN() checks to correctly handle legitimate zero values (0%, 0.00).
- **Status Workflow:** Implements a state machine for the sales lifecycle (Quotation → Proposal Sent → Order → Confirmed → In Travel → Completed → Canceled/Refunded).
- **Validation:** Utilizes `express-validator` for robust input validation.
- **Error Handling:** Centralized error responses with appropriate HTTP status codes.

## Data Storage

**Database:** PostgreSQL, accessed via the `pg` driver with connection pooling. The schema is normalized and relational, supporting complex travel sales scenarios.

**Core Tables:** Key tables include `clientes`, `passageiros`, `fornecedores`, `usuarios` (employee management with three roles: Vendedor, Supervisor, Diretor; cargo field is nullable for backward compatibility), `usuario_cargos` (many-to-many relationship allowing employees to hold multiple roles with individual commission rates per role), `vendas`, `venda_itens` (with liquidation config: forma_liquidacao, origem_comissao, percentual_misto, valor_agencia_misto, valor_direto_misto), `venda_passageiros`, `venda_status_historico`, `venda_pagamentos`, `formas_pagamento`, `parcelas` (with detailed payment metadata), `documentos`, `contas_receber`, `contas_pagar`, `venda_comissoes` (manages commissions with support for fixed and percentage values, automatic calculation, contas_pagar integration, and cargo field to track which role earned the commission), `contas_bancarias` (bank accounts with balance tracking), and `categorias_plano_contas` (hierarchical chart of accounts with codigo, descricao, tipo [receita/despesa], categoria_pai_id for parent-child relationships, and nivel for hierarchy depth). This design supports multiple items, passengers, flexible payment structures, three liquidation scenarios with split payments, multi-role employee management, comprehensive commission management with role tracking, bank account management, and hierarchical financial categorization.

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
- Includes a database reset/initialization script (`npm run db:reset`).

**Key Integration Points:**
- PDF generation for sales documents (quotations, invoices, confirmations) using PDFKit.
- Static file serving for frontend assets.
- A health check endpoint (`/api/health`) for monitoring.