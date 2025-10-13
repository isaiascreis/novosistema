# Overview

This ERP system is a full-stack web application designed for travel agencies, primarily focusing on a Sales Module. It manages the entire sales lifecycle, including client, supplier, and passenger management, multi-item sales, installment payments, and document generation. The system aims to streamline travel sales operations, enhancing efficiency and accuracy for travel agencies, with a market potential to revolutionize how small to medium-sized travel businesses manage their sales and financial processes.

# Recent Changes

**October 13, 2025 (Latest - Mandatory Venda Linking):**
- **🔒 Mandatory Transaction-Sale Linking:** Implemented mandatory venda_id requirement for ALL financial transactions (contas_receber and contas_pagar), ensuring complete traceability and eliminating orphaned financial entries. Changes include:
  - **Frontend Validation:** Added required "Reserva/Venda Vinculada" select field in detalhes-lancamento-page with comprehensive error handling (gracefully handles 401/500/network errors, displays clear user-friendly messages when vendas list is empty or fails to load)
  - **Backend Enforcement:** Added mandatory validation in POST /financeiro/contas-receber (line 109) and POST /financeiro/contas-pagar (line 585) - API returns 400 "Venda/Reserva vinculada é obrigatória" if venda_id missing
  - **Automatic History Display:** Transactions automatically appear in sale's financial history via existing GET /vendas/:id/contas-receber and GET /vendas/:id/contas-pagar endpoints
  - **Dashboard Resilience:** Fixed crash in carregarDashboard() when vendas API returns non-array responses (401/500) by adding Array.isArray() guards before all array operations (length, reduce, slice, map)
  - **UX Improvements:** Modal remains functional even when vendas fetch fails, providing retry guidance instead of blocking user completely

**October 13, 2025:**
- **🔧 Critical Bug Fixes - Multiple System Errors Resolved:**
  - **Field Mapping Errors Fixed:** Corrigidos campos "undefined" em selects de Plano de Contas (cat.nome → cat.descricao) e Contas Bancárias (tipo_conta → tipo, numero_conta → conta) na página de novo lançamento financeiro.
  - **SQL Error in Widgets:** Removida duplicação de parâmetros no UNION ALL query que causava erro "bind message supplies 2 parameters, but prepared statement requires 1".
  - **Metas Endpoint 500 Error:** Substituído `db.query()` por `db.pool.query()` em todas as queries do arquivo metas.js, resolvendo erro 500 em /api/metas/ativas-com-progresso.
  - **Duplicate Function Error:** Renomeada função `excluirLancamento` duplicada para `excluirLancamentoExtrato` no módulo de extrato bancário, preservando a função original para vendas.
  - **Payment Method Lowercase:** Sistema agora converte método de pagamento para minúsculo antes de salvar (constraint do banco requer 'pix', 'cartao', etc.).
  - **Migration Endpoint:** Criado endpoint temporário `/api/migration/fix-constraint-tipo-origem` para atualizar constraint de produção com tipo 'repasse_cliente_fornecedor'.
- **✨ UX Enhancement - Financial Launch Workflow:** Após salvar lançamento financeiro, sistema agora exibe alerta visual (✅ sucesso / ❌ erro) e navega automaticamente para a aba "Lançamentos Financeiros" da venda, eliminando navegação manual. **Cards de resumo financeiro (Valor Total, Valor Liquidado, Valor Pendente) atualizam automaticamente** via chamada explícita a `carregarLancamentosVenda()`. Tratamento robusto de erros com fallback para mensagens HTTP quando JSON parse falhar. Corrigido bug onde função `carregarDetalhesVenda` não existia (substituída por `verDetalhes` com await para evitar condição de corrida).
- **🔧 Critical Bug Fix - DELETE Operations Error Handling:** Corrigido erro "Unexpected token '<', '<!DOCTYPE '... is not valid JSON" que ocorria ao excluir lançamentos financeiros, itens, comissões, fornecedores e usuários. Todas as funções DELETE agora fazem tratamento seguro de resposta com try/catch ao fazer parse de JSON, evitando crashes quando o servidor retorna HTML ao invés de JSON. Funções corrigidas: excluirLancamento (2 versões), excluirItem, excluirComissao, excluirFornecedor, desativarUsuario, excluirLancamentoDetalhes.

**October 13, 2025:**
- **Bug Fix - REPASSE Cliente x Fornecedor:** Corrigida constraint SQL em `contas_pagar` para permitir o tipo `repasse_cliente_fornecedor`. Sistema agora salva corretamente lançamentos de pagamento direto cliente→fornecedor. Modal de lançamento agora carrega todos os fornecedores cadastrados (via `/api/fornecedores`) com feedback visual de carregamento/erro.
- **Aluguel de Carro Service:** Novo tipo de serviço adicionado com formulário completo (locadora, veículo, retirada/devolução, proteções, políticas). Integrado em todo o sistema com ícone 🚗.
- **Contract Enhancement:** Contratos agora exibem informações específicas de Transfer (Origem, Destino, Data e Hora) e Transporte (Hora, Embarque, Transporte, Detalhes, Empresa) extraídas de `campos_especificos`. Comissões de vendedores (tipo_origem = 'agencia_vendedor') foram removidas da visualização do contrato para melhor clareza documental.
- **Critical Bug Fix - Deletion of Financial Entries:** Resolved production error "Unexpected token '<', '<!DOCTYPE '... is not valid JSON" when deleting financial entries. Both deletion functions (`excluirLancamento` and `excluirLancamentoDetalhes`) now properly prompt for cancellation reason (`motivo_cancelamento`) and send it with correct JSON headers to backend DELETE endpoints. Enhanced error handling with console logging and user-friendly alerts.
- **Transport Services Contract Display:** Contratos de transporte agora exibem datas de Ida e Volta quando disponíveis, buscando de múltiplos campos (`data_servico`, `data_ida`, `data_inicio`, `data_retorno`, `data_volta`, `data_fim`) com exibição condicional.
- **🆕 New Financial Launch Page (Dedicated Full-Screen):** Replaced modal-based financial entry creation with a dedicated full-screen page (`novo-lancamento-page`). Features include: comprehensive form with supplier/vendor selection, automatic calculation of outstanding balance for partial payments, date fields (due date, competence, settlement), payment method and bank account selection, file upload for payment receipts/attachments (PDF/JPG/PNG up to 10MB), real-time financial summary with visual status indicators, supplier details card showing contact information when selected, and navigation back to sale view. Aligns with system design directive to avoid modals for complex data entry views.

# User Preferences

Preferred communication style: Simple, everyday language.

# System Architecture

## Frontend Architecture

**Technology Stack:** Vanilla JavaScript with server-side rendering, utilizing native DOM manipulation and the Fetch API. It implements a Single-Page Application (SPA) pattern with tab-based navigation and a responsive design featuring a gradient purple theme.

## Backend Architecture

**Technology Stack:** Node.js with Express.js, employing a RESTful API design. It features modular route organization, PostgreSQL database interaction via the `pg` driver, environment-based configuration with `dotenv`, and input validation using `express-validator`.

**Key Design Decisions:**
- **Sales Management:** Sequential sales numbering, automated calculations (totals, markup, fees, discounts), and three liquidation scenarios per item.
- **Financial Integration:** Automatic generation of accounts receivable and payable, DRE report system with hierarchical categories, full-page interactive bank statement with reconciliation, cross-entity financial forms supporting clients and suppliers, and an automatic REPASSE system for client-to-supplier payments.
- **Workflow & Status:** Implements a state machine for the sales lifecycle and handles legitimate zero values for numeric inputs. Sales auditing system to lock sales from further edits.
- **Authentication & Authorization:** CPF-based login with Argon2id hashing, session management, account lockout, and hierarchical role-based access control with commission management.
- **Document Generation:** Server-side PDF generation for contracts using PDFKit, with a card-based design, print-optimized CSS, and dynamic content population.
- **Data Management:** Transactional item deletion and reordering, consolidated passenger logic for contracts, and robust deletion safety.
- **User Interface & Experience:** Standardized typography, age display with icons for passengers, comprehensive client/passenger profile views, advanced filtering for lists. Dedicated full-screen views for transaction details and client profiles, replacing modal-based editing.
- **System Robustness:** Defensive null checks, safe form reset functions, and clear separation of concerns.
- **Financial Projection (Cash Flow):** Visualizes daily bank balance evolution with customizable period filters, multi-account selection, toggle for pending/settled transactions, Chart.js line graph, daily breakdown table, summary metrics, and alerts for negative balances. Includes Lucro Necessário/Lucro Ideal Analysis.
- **Recurring Transactions:** Supports automated recurrence for receivables and payables with daily, weekly, monthly, or custom intervals, generating linked transactions with group IDs.
- **Liquidation System:** Dedicated "LIQUIDAÇÃO" modal supporting total and partial liquidation with options for payment method, bank account, date, and observations.
- **Commission Tracking:** Improved pending commissions widget filtering for accurate display.
- **Real-time Notifications:** Automatic refresh of dashboard widgets after financial operations.
- **CRM 360° Module (WhatsApp Integration):** Complete customer service module with WhatsApp Business API integration, including database schema for conversations, messages, agents, and templates, a 360° toggle interface, WhatsApp webhook, Socket.IO for real-time events, security middleware, automatic client linking, multi-agent support, and persistent message storage.
- **Goals and Rewards System (Metas e Premiações):** Comprehensive goal management system for sales targets with flexible configuration options. Supports three goal types (sales revenue, profit, reservations count), three period options (weekly, monthly, custom), and three incentive rules: commission doubling above threshold, fixed bonus upon reaching target, and custom benefits/perks. Full CRUD interface with modal-based form and list view displaying active/inactive status and configured incentives.
- **Commissions Report (Relatório de Comissões):** Comprehensive reporting system for sales commissions with advanced filtering and status tracking. Features include: vendor-based filtering (multi-select), date range filters, four distinct status categories (liquidado, em_aberto, cancelado, prejuízo) with intelligent business logic, summary cards displaying totals by status, detailed table with links to sales records, commission liquidation functionality, and data export capabilities. The system integrates with existing venda_comissoes and contas_pagar tables, maintaining data consistency across financial operations.

## Data Storage

**Database:** PostgreSQL, accessed via the `pg` driver with connection pooling. The schema is normalized and relational, supporting complex travel sales scenarios. Core tables manage clients, passengers, suppliers, users, sales, sale items, payments, documents, accounts receivable/payable, bank accounts, hierarchical chart of accounts, company configurations, and CRM data (conversations, messages, agents, tags).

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

**Frontend Libraries (CDN):**
- `flatpickr`: Date picker for forms.
- `Chart.js`: Data visualization library.
- `socket.io-client`: Socket.IO client library.

**Database:**
- PostgreSQL database (connection via `DATABASE_URL` environment variable).

**Key Integration Points:**
- PDF generation for sales documents.
- WhatsApp Business API (via Meta Cloud API webhook).
- A health check endpoint (`/api/health`) for monitoring.