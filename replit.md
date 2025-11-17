# Overview

This ERP system is a full-stack web application for travel agencies, primarily focusing on a Sales Module. It manages the entire sales lifecycle, including client, supplier, and passenger management, multi-item sales, installment payments, and document generation. The system aims to streamline travel sales operations, enhancing efficiency and accuracy for travel agencies by offering features like automatic revenue recognition, mandatory financial transaction linking, and a comprehensive reservation audit system.

# User Preferences

Preferred communication style: Simple, everyday language.

# System Architecture

## Frontend Architecture

**Technology Stack:** Vanilla JavaScript with server-side rendering, native DOM manipulation, and the Fetch API, implementing a Single-Page Application (SPA) pattern with tab-based navigation. It features a responsive design using Mondial brand colors and utilizes dedicated full-screen pages for complex data entry.

## Backend Architecture

**Technology Stack:** Node.js with Express.js, employing a RESTful API design. It uses PostgreSQL via the `pg` driver, `dotenv` for configuration, and `express-validator` for input validation.

**Key Design Decisions:**
- **Sales Management:** Sequential numbering, automated calculations, three liquidation scenarios per item, and a sales auditing system.
- **Financial Integration:** Automated generation of accounts receivable/payable, DRE report system, interactive bank statement with reconciliation, and intelligent revenue recognition. Includes a Bank Balance Adjustment System and automated recurrence for financial entries.
- **Workflow & Status:** State machine for sales lifecycle and handling of legitimate zero values.
- **Authentication & Authorization:** CPF-based login with Argon2id hashing, session management, account lockout, hierarchical role-based access control, and active user filtering.
- **Document Generation:** Server-side PDF generation for contracts using PDFKit, with dynamic content and print-optimized CSS. Includes a "Hotel Thank You Letter" feature and role-based deletion controls for contracts.
- **Data Management:** Transactional item deletion/reordering, consolidated passenger logic, and robust deletion safety.
- **User Interface & Experience:** Standardized typography, age display for passengers, comprehensive profile views, advanced filtering, modern login, and custom confirm modals. Dashboards include a period selector, supplier logos, a visual informative banner for weekly goals, and role-based filtering (`scope=own` parameter for vendors/supervisors). A "Vendedor do Mês" recognition banner displays the top-performing seller based on net profit.
- **System Robustness:** Defensive null checks, clear separation of concerns, robust error handling, array validation, production-grade stability (PostgreSQL connection pooling, global error handlers), and comprehensive error logging.
- **Financial Projection:** Visualizes daily bank balance evolution with customizable filters and a Chart.js line graph, including Lucro Necessário/Ideal Analysis.
- **CRM 360° Module (WhatsApp Integration):** Complete customer service module with WhatsApp Business API integration. Features a modern UI with conversation management, real-time updates via Socket.IO, comprehensive filtering, message sending (text, audio, attachments), agent assignment, multi-format audio playback, emoji picker, and automatic media caching/conversion. Advanced features include transfer history, auto-assignment, duplicate conversation detection, and a multi-line auto attendant system. A modern modal interface (`templates-waba.js`) for sending pre-approved WABA templates with category-based navigation, responsive layout, dynamic variable input, and real-time search/filter.
- **Goals and Rewards System:** Comprehensive goal management for sales targets with a director-only dashboard. Goal calculations count only audited sales. Features an enhanced multi-level escalating bonus system displayed in vendor/supervisor dashboards with visual conquest indicators, bonus amounts, and rules.
- **Commissions System:** Manages commissions based on **net profit** with detailed breakdowns.
- **Expense Analysis Dashboard:** Visual dashboard for expense tracking.
- **Client Assignment System:** Hierarchical client assignment with access control.
- **Supplier Management:** Comprehensive supplier system with service type selection, commission tracking, and logo upload/display.
- **Data Validation & Normalization:** Automatic normalization and validation of payment methods.
- **Visual Chart of Accounts Selector:** Modern modal interface for hierarchical tree structure, search, and colored icons.
- **Chart of Accounts Repasse Field:** Categories can be marked as "Repasse" to exclude them from financial result calculations.
- **Landing Page SaaS:** Professional landing page for selling the system with a hero section, feature showcase, pricing, and contact form.
- **AI Chatbot Widget:** Intelligent chatbot on the landing page powered by OpenAI GPT-4o-mini.
- **Reservations Calendar:** Intelligent reservation management system with a 3-tab interface, task management, hierarchical access, and automatic task generation/assignment.
- **Reservation Audit System:** Comprehensive audit control system allowing directors to lock reservations, track history, and display an "AUDITADA" badge.
- **Digital Signature System (Lei nº 14.063/2020 Compliant):** Advanced electronic signature system for travel contracts with dual-signature workflow (client + director), token-based access, mobile-friendly capture, document/selfie upload for biometric verification, and server-side metadata capture. Signed PDFs integrate with existing contract templates, including contract details, digital signature page with timestamps/metadata, identification documents page, and legal validation. Includes a director-only dashboard with notifications.
- **Modular Frontend Architecture:** Progressive migration from a monolithic `app.js` to modular components (`client/public/modules/`) for improved maintainability, parallel development, and scalability. Initial modules include `financeiro-utils.js` and `recebimento-fornecedor.js`.
- **Supplier-Agency Receivables (Fornecedor x Agência):** Dedicated module for registering amounts to be received from suppliers (commissions, reimbursements, credits) with a modal interface, automatic validation, and integration with the accounts receivable system.

## Data Storage

**Database:** PostgreSQL, accessed via the `pg` driver with connection pooling. The normalized relational schema manages various entities including clients, sales, financial records, and CRM data.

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
- WhatsApp Business API (via Meta Cloud API).
- OpenAI GPT-4o-mini.

# Deployment

**Target Environment:** cPanel with Node.js 18+ and PostgreSQL 12+

**Deployment Documentation:**
- `INICIO-AQUI.md`: Entry point with quick navigation to appropriate guides
- `DEPLOYMENT.md`: Complete step-by-step guide for beginners with detailed explanations
- `RESUMO-RAPIDO-DEPLOY.md`: Quick 10-step guide for experienced users
- `CHECKLIST-DEPLOY.md`: Printable checklist for tracking deployment progress
- `README-DEPLOY.md`: Index of all deployment files and their purposes

**Configuration Files:**
- `.env.production.template`: Template for production environment variables
- `.htaccess`: Apache/Passenger configuration with security headers and caching
- `package.production.json`: Optimized package.json for production
- `server/index.production.js`: Production-optimized server configuration

**Deployment Tools:**
- `export-database.sh`: Script to export PostgreSQL database to SQL file

**Deployment Strategy:**
- cPanel uses Passenger to manage Node.js applications automatically
- PostgreSQL database with connection pooling (max 20 connections)
- Static files served via Apache with caching optimizations
- Environment variables configured via cPanel interface (not .env file)
- File uploads stored in `uploads/` and `attached_assets/` directories
- Sessions persisted in PostgreSQL via connect-pg-simple

**Post-Deployment Checklist:**
- Change default admin password
- Configure SSL/HTTPS
- Set up automatic database backups
- Configure WhatsApp Business API credentials (optional)
- Configure OpenAI API key for chatbot (optional)
- Train team members on system usage