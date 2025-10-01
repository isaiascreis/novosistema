# Overview

This is an ERP system designed specifically for travel agencies, focusing on the sales module (Módulo de Vendas). The system manages the complete sales lifecycle including client management, supplier coordination, passenger information, payment processing, and document generation. It's a full-stack web application built to handle travel package sales with features for managing multiple items per sale, passenger assignments, installment payments, and PDF document generation.

# User Preferences

Preferred communication style: Simple, everyday language.

# Recent Changes (2025-10-01)

**Sprint: EXPANSÃO MASSIVA DOS MODAIS - NÍVEL PROFISSIONAL COMPLETO**

Todos os modais expandidos para o nível máximo de detalhamento profissional:

**✈️ Modal Aéreo - Expandido:**
- **Identificação**: PNR/Localizador, cia aérea, family tarifária, classe de reserva, bilhetes eletrônicos (múltiplos)
- **Múltiplos Trechos Dinâmicos**: Sistema completo adicionar/remover trechos (mínimo 1 obrigatório)
  - Origem/Destino IATA, nº voo, data/hora partida/chegada, duração auto-calculada
  - Função `adicionarTrecho()` e `removerTrecho()` com validação
- **Franquias Detalhadas**: Bagagem de mão (qtd/peso/dim), porão (qtd/peso), excesso
- **Assentos/Serviços**: Seleção assentos, SSR (refeições, assistência), preferências
- **Tarifas Completas**: Base, taxas (DU/YR/YQ/outros), valor total, serviços EMD
- **Políticas**: Cancelamento, alteração, reembolso, no-show, penalidades detalhadas
- **Observações para Voucher**: Instruções específicas para passageiros

**🏨 Modal Hotel - Expandido:**
- **Identificação**: Nome, cidade/UF, localizador, categoria (estrelas)
- **Estadia Completa**: Check-in/out com cálculo automático de noites (`calcularNoites()`)
- **Acomodação**: Regime (café/meia pensão/all inclusive), tipo quarto, qtd apartamentos
- **Rooming List**: Nome hóspede, tipo cama, extras (cama extra, berço)
- **Amenidades**: Wi-Fi, café manhã, estacionamento, piscina, academia, spa, transfer
- **Políticas**: Cancelamento, no-show, check-in antecipado, late checkout
- **Taxas Locais**: Taxa resort fee, turismo, city tax
- **Inclusões/Instruções**: Café manhã, jantar, transfer, check-in

**🚐 Modal Transfer/Locação - Separado e Expandido:**
- **Toggle Dinâmico**: Sistema `toggleTipoTransfer()` alterna campos transfer/locação
- **Transfer Privativo/Compartilhado**:
  - Tipo, veículo, capacidade passageiros/bagagens
  - Origem/destino endereços, data/hora, janela espera
  - Voo relacionado, nome motorista/empresa
  - Extras (cadeirinha, Wi-Fi, água), observações
- **Locação de Veículo**:
  - Retirada/devolução (local/data/hora)
  - Categoria, modelo, KM livre/limitada
  - Condutor adicional, idade mínima
  - Seguros (básico/completo/terceiros), franquias
  - Combustível, políticas específicas
- **Políticas**: Cancelamento para ambos os tipos

**📦 Modal Pacote - Expandido:**
- **Identificação**: Nome, operadora, código OS, destinos múltiplos
- **Período**: Data início/fim com cálculo de noites
- **Composição Detalhada**: Checkboxes para aéreo, hotel, transfer, passeios, refeições, seguro
- **Inclusões/Exclusões**: Detalhamento completo do que está/não está incluído
- **Regime**: All inclusive, meia pensão, só café
- **Passeios**: Lista detalhada de atividades incluídas
- **Tabela de Preços**: SGL/DBL/TRPL/CHD, valores por ocupação
- **Upgrades/Opcionais**: Disponíveis, custos adicionais
- **Políticas**: Cancelamento, alteração

**🎫 Modal Ingresso - Expandido:**
- **Identificação**: Evento/local, categoria/setor, tipo ticket
- **Tipos**: Inteira, meia-entrada, infantil, sênior, cortesia
- **Agendamento**: Data evento, horário/slot, duração
- **Validação**: Código voucher, local retirada, instruções acesso
- **Restrições**: Idade mínima, altura, documentos necessários
- **Políticas**: Cancelamento, alteração, troca

**🛡️ Modal Seguro - Expandido:**
- **Identificação**: Seguradora, nome plano, apólice, área cobertura
- **Vigência Detalhada**: Início/fim com cálculo de dias, por passageiro
- **Coberturas Completas**: Médica, bagagem, odontológica, outras, valores
- **Franquias**: Por tipo de cobertura
- **Elegibilidade**: Idade, pré-existências, exclusões
- **Atendimento 24h**: Telefones, app/WhatsApp, instruções acionamento
- **Observações**: Documentos necessários, procedimentos

**💰 Modal Taxa - Expandido:**
- **Tipo Específico**: DU, serviço, embarque, turística, resort fee, outras
- **Base de Cálculo**: Por passageiro/reserva/noite/quarto/trecho com seleção
- **Cálculo Automático**: Função `calcularQuantidadeTaxa()` ajusta quantidade baseada na base
- **Incidência**: Vínculo a item específico, comissionável (sim/não)
- **Exibição**: Nome personalizado, observações

**Campos Comuns Expandidos (Todos os Modais):**
- Upload de anexos (contratos, vouchers, etc.)
- Fornecedor, quantidade, moeda, custo unitário, preço venda
- Comissão fornecedor (% ou valor fixo)
- Passageiros vinculados (múltipla seleção)
- Observações gerais e específicas

**Funções Auxiliares Implementadas:**
- `adicionarTrecho()`: Adiciona trechos dinâmicos ao aéreo
- `removerTrecho(btn)`: Remove trecho com validação (mínimo 1)
- `calcularNoites()`: Calcula noites hotel/pacote automaticamente
- `toggleTipoTransfer()`: Alterna campos transfer/locação
- `calcularQuantidadeTaxa()`: Ajusta quantidade baseada na base de cálculo

**Função salvarItem() COMPLETAMENTE ATUALIZADA:**
- Captura TODOS os campos expandidos de cada tipo
- Coleta array de trechos múltiplos (aéreo)
- Diferencia transfer de locação dinamicamente
- Salva composição do pacote como objeto
- Persiste tabelas de preço por ocupação
- Serializa todos campos específicos e anexos

**Integração Backend:**
- Frontend envia estrutura completa via `itensVenda` array
- Próxima etapa: Atualizar backend para persistir campos expandidos

**Sprint: Interface de Lançamento de Itens - BASE**

Interface moderna com grade de ícones:
- **Grade de Ícones**: Cards visuais com ícones para cada tipo
- **Modais Dinâmicos**: Modal adapta campos por tipo selecionado
- **Validações em Tempo Real**: Alertas margem/lucro negativo
- **Cards de Resumo**: Totais calculados com indicadores
- **Ações Completas**: Editar, Duplicar, Remover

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
