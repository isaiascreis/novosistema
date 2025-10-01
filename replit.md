# Overview

This is an ERP system designed specifically for travel agencies, focusing on the sales module (Módulo de Vendas). The system manages the complete sales lifecycle including client management, supplier coordination, passenger information, payment processing, and document generation. It's a full-stack web application built to handle travel package sales with features for managing multiple items per sale, passenger assignments, installment payments, and PDF document generation.

# User Preferences

Preferred communication style: Simple, everyday language.

# Recent Changes (2025-10-01)

**Sprint: Interface de Lançamento de Itens - CONCLUÍDO**

Nova interface moderna e intuitiva para adicionar itens à venda:
- **Grade de Ícones**: Substituiu dropdown por cards visuais com ícones para cada tipo (✈️ Aéreo, 🏨 Hotel, 🚐 Transfer, 📦 Pacote, 🎫 Ingresso, 🛡️ Seguro, 💰 Taxa)
- **Modais Dinâmicos por Tipo**: Modal único que adapta campos conforme o serviço selecionado
- **Campos Específicos Completos**:
  - Aéreo: PNR/Localizador, cia aérea, trechos/voos, franquia bagagem, classe/tarifa, regras/penalidades
  - Hotel: Nome hotel, check-in/out, regime hospedagem, tipo apartamento, rooming list
  - Transfer: Tipo (privativo/compartilhado/locação), origem/destino, data/hora serviço
  - Pacote: Composição (checkboxes), inclusões, exclusões
  - Ingresso: Tipo, local/experiência, data
  - Seguro: Seguradora/plano, vigência início/fim, coberturas
  - Taxa: Tipo (DU/serviço/embarque/local)
- **Campos Comuns**: Fornecedor, quantidade, moeda, custo unitário, preço venda, comissão fornecedor, passageiros vinculados, observações
- **Validações em Tempo Real**: Alertas visuais para margem negativa (preço < custo) e lucro negativo (comissão consome margem)
- **Cards de Resumo**: Exibição visual de itens com totais calculados (custo, venda, lucro) e indicadores de margem
- **Ações Completas**: Editar (reabre modal preenchido), Duplicar (clona item), Remover (com confirmação)
- **Integração Backend**: Array `itensVenda` envia todos campos específicos via POST /api/vendas

**Sprint: Módulo de Vendas Avançado - BASE COMPLETA**

Backend e funcionalidades profissionais implementadas:
- **Abertura de venda**: Número automático, data, canal (loja/WhatsApp/site), vendedor com comissão
- **Workflow expandido**: Cotação → Proposta enviada → Pedido → Confirmada → Em viagem → Concluída → Cancelada/Reembolsada
- **Cliente e Passageiros**: Cliente principal + múltiplos passageiros com CPF/passaporte, data nasc., email, telefone, preferências
- **Precificação avançada**: Moeda por item, conversão automática, markup configurável, descontos e acréscimos
- **Pagamento flexível**: Split por passageiro, sinal x saldo, múltiplas formas
- **Integração financeira inteligente**:
  - Cotação/Proposta/Pedido: Não gera financeiro
  - Confirmada: Gera recebíveis (por parcelas) + comissões vendedor + contas a pagar fornecedores
- **Documentos**: Proposta, Contrato, Voucher por serviço
- **Sistema de permissões**: Vendedor (sua venda), Financeiro (valores), Admin (tudo)

# System Architecture

## Frontend Architecture

**Technology Stack:** Vanilla JavaScript with server-side rendering
- Single-page application (SPA) pattern using tab-based navigation
- Static HTML/CSS/JS files served from `client/public/` directory
- No frontend framework - uses native DOM manipulation and Fetch API
- Responsive design with gradient purple theme using modern CSS

**Key Design Decision:** The choice to use vanilla JavaScript instead of a framework like React or Vue keeps the application lightweight and reduces complexity for a focused ERP module. This approach is suitable for the scope of this travel agency sales system.

## Backend Architecture

**Technology Stack:** Node.js with Express.js
- RESTful API design pattern
- Modular route organization with separate files per resource
- PostgreSQL database with direct query execution (pg driver)
- Environment-based configuration using dotenv
- Express-validator for input validation

**API Structure:**
- `/api/clientes` - Client management endpoints (CRUD)
- `/api/vendas` - Sales management with business logic (main entity)
- `/api/fornecedores` - Supplier management (CRUD)
- `/api/passageiros` - Passenger management (CRUD)
- `/api/pagamentos` - Payment processing and installment creation
- `/api/documentos` - PDF document generation
- `/api/health` - Health check endpoint

**Key Design Decisions:**
- **Transaction Management:** All critical operations use database transactions (BEGIN/COMMIT/ROLLBACK) to ensure data consistency
- **Automated Calculations:** Sales totals, markup, fees, and discounts are calculated automatically by the backend
- **Financial Integration:** Creates accounts receivable and payable automatically based on sales workflow
- **Status Workflow:** Implements a state machine for sales lifecycle (cotacao→pedido→confirmado→finalizado)
- **Validation:** Express-validator is used for input validation on critical endpoints
- **Error Handling:** Centralized error responses with appropriate HTTP status codes

## Data Storage

**Database:** PostgreSQL (via pg driver)
- Connection pooling for efficient database access
- Schema includes multiple related tables with foreign key relationships

**Core Tables:**
- `clientes` - Customer information (name, email, phone, CPF/CNPJ, address)
- `passageiros` - Passenger details (name, CPF, RG, birthdate, passport)
- `fornecedores` - Suppliers (name, type, contact, default commission rate)
- `vendas` - Sales records with complete financial breakdown
  - Fields: subtotal, total_custo, markup_valor, markup_percentual, fee_agencia, desconto_percentual, desconto_valor, total_venda
- `venda_itens` - Line items with individual margins and costs
- `venda_passageiros` - Many-to-many relationship between sales and passengers
- `venda_status_historico` - Status change audit trail with user and timestamp
- `venda_pagamentos` - Payment terms with installment configuration
- `formas_pagamento` - Payment methods with fees (percentage and fixed)
- `parcelas` - Individual installments with due dates and payment tracking
- `documentos` - Generated documents with metadata (path, size, hash)
- `contas_receber` - Accounts receivable linked to parcels
- `contas_pagar` - Accounts payable linked to suppliers

**Schema Design Rationale:** The normalized relational structure supports complex travel sales scenarios where a single sale can have multiple items (flights, hotels, packages), multiple passengers, and flexible payment arrangements with installments. The financial integration ensures that receivables and payables are automatically created and tracked.

## External Dependencies

**Third-Party NPM Packages:**
- `express` (^4.18.2) - Web application framework
- `pg` (^8.11.3) - PostgreSQL client for Node.js
- `cors` (^2.8.5) - Cross-Origin Resource Sharing middleware
- `dotenv` (^16.3.1) - Environment variable management
- `express-validator` (^7.0.1) - Request validation middleware
- `pdfkit` (^0.13.0) - PDF document generation library
- `uuid` (^9.0.1) - Unique identifier generation

**Database:**
- PostgreSQL database (connection via DATABASE_URL environment variable)
- Database reset/initialization script: `npm run db:reset` (drops and recreates all tables)

**Key Integration Points:**
- PDF generation for sales documents (quotations, invoices, confirmations) using PDFKit
- No external API integrations currently implemented
- Static file serving for frontend assets
- Health check endpoint (`/api/health`) for monitoring

**Deployment Considerations:**
- Server runs on port 5000 (bound to 0.0.0.0)
- Environment variables required: DATABASE_URL (auto-configured in Replit)
- Database schema must be initialized before first use via `node server/db-reset.js`
- Workflow configured: "Server" runs `node server/index.js`

## Known Limitations

**Edge Cases for Future Sprints:**
- Re-confirmation after editing parcels: When a sale is confirmed, then status changed back, parcels edited, and re-confirmed, the old accounts receivable remain. Consider implementing synchronization logic.
- Item updates after confirmation: Editing items after accounts payable are created doesn't update the payables. Future enhancement: recalculate and sync accounts payable when items change.
