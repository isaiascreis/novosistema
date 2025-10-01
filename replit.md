# Overview

This ERP system is tailored for travel agencies, primarily focusing on the "Módulo de Vendas" (Sales Module). It manages the entire sales lifecycle, encompassing client and supplier management, passenger details, payment processing, and document generation. The system is a full-stack web application designed to handle travel package sales, including multi-item sales, passenger assignments, installment payments, and PDF document creation. Its business vision is to streamline travel sales operations, enhancing efficiency and accuracy for travel agencies.

# User Preferences

Preferred communication style: Simple, everyday language.

# System Architecture

## Frontend Architecture

**Technology Stack:** Vanilla JavaScript with server-side rendering, utilizing native DOM manipulation and the Fetch API. It implements a Single-Page Application (SPA) pattern with tab-based navigation and a responsive design featuring a gradient purple theme. The choice of vanilla JS prioritizes a lightweight application and reduced complexity.

## Backend Architecture

**Technology Stack:** Node.js with Express.js, employing a RESTful API design. It features modular route organization, PostgreSQL database interaction via the `pg` driver, environment-based configuration with `dotenv`, and input validation using `express-validator`.

**API Structure:** The API includes endpoints for `clientes`, `vendas`, `fornecedores`, `passageiros`, `pagamentos`, `documentos`, and `health`.

**Key Design Decisions:**
- **Transaction Management:** Critical operations use database transactions for data consistency.
- **Automated Calculations:** Sales totals, markup, fees, and discounts are calculated automatically.
- **Financial Integration:** Automatically generates accounts receivable and payable based on the sales workflow.
- **Status Workflow:** Implements a state machine for the sales lifecycle (Quotation → Proposal Sent → Order → Confirmed → In Travel → Completed → Canceled/Refunded).
- **Validation:** Utilizes `express-validator` for robust input validation.
- **Error Handling:** Centralized error responses with appropriate HTTP status codes.

## Data Storage

**Database:** PostgreSQL, accessed via the `pg` driver with connection pooling. The schema is normalized and relational, supporting complex travel sales scenarios.

**Core Tables:** Key tables include `clientes`, `passageiros`, `fornecedores`, `vendas`, `venda_itens`, `venda_passageiros`, `venda_status_historico`, `venda_pagamentos`, `formas_pagamento`, `parcelas`, `documentos`, `contas_receber`, and `contas_pagar`. This design supports multiple items, passengers, and flexible payment structures.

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