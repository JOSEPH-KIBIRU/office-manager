# Baseline Audit — 7 December 2026

Production origin: `https://officemanager.pigiecore.co.ke`  
Audit type: read-only baseline. No application code was changed for these measurements.

## 1. Lighthouse mobile performance

Tool: Lighthouse `13.7.0`  
Form factor: mobile (`412 × 823`, DPR `1.75`)  
Throttling: simulated Slow 4G (`1,474.56 Kbps` down, `675 Kbps` up, `150 ms` RTT, `4×` CPU slowdown)  
Each URL was measured once against production.

| Page | Performance score | LCP | INP | CLS | TBT |
|---|---:|---:|---:|---:|---:|
| `/` | 73 | 3.24 s | N/A* | 0 | 344 ms |
| `/solutions/payroll` | 68 | 1.83 s | N/A* | 0 | 988 ms |

Additional lab metrics:

| Page | FCP | Speed Index | TTI | Max Potential FID |
|---|---:|---:|---:|---:|
| `/` | 2.64 s | 8.64 s | 3.77 s | 553 ms |
| `/solutions/payroll` | 1.83 s | 10.76 s | 3.76 s | 530 ms |

\* **INP was not available from this Lighthouse run.** Lighthouse 13.7 reported the INP breakdown insight as `notApplicable` because a single-page lab audit has no user interactions to measure. INP is a field metric; no CrUX/PageSpeed Insights data could be retrieved without an API key/available field data. TBT is recorded above as the lab responsiveness proxy.

Lighthouse JSON reports were generated in the local temp directory (`lh-home.json`, `lh-payroll.json`).

## 2. Homepage DOM size

Lighthouse `dom-size-insight` for `/`:

- **Total DOM elements: 1,221**
- DOM depth: 16
- Maximum children of one element: 30

For comparison, `/solutions/payroll` measured 186 elements.

## 3. Sitemap route audit

Sitemap: `https://officemanager.pigiecore.co.ke/sitemap.xml`  
Sitemap HTTP status: **200**  
Routes discovered: **41**

Results:

- Routes returning HTTP 200: **41 / 41**
- Routes returning non-200: **0**
- HTML pages with a title: **40 / 40**
- HTML pages with a meta description: **40 / 40**
- Duplicate non-empty titles: **0**
- Duplicate non-empty descriptions: **0**
- `/llms.txt` is intentionally a plain-text AI-discovery resource, not an HTML page; it has no `<title>` or meta description by design.

| Route | Status | Title | Description |
|---|---:|---|---|
| `/` | 200 | Office Manager \| Payroll, Compliance & Office Software Kenya | Unique |
| `/solutions` | 200 | Office Management Solutions for Kenyan Businesses \| Office Manager | Unique |
| `/industries` | 200 | Office Management Software by Industry \| Office Manager | Unique |
| `/pricing` | 200 | Pricing \| Office Manager for Kenyan SMEs | Unique |
| `/security` | 200 | Security & Trust \| Office Manager | Unique |
| `/status` | 200 | Service Status \| Office Manager | Unique |
| `/about` | 200 | About Office Manager \| Built for Kenyan SMEs | Unique |
| `/templates` | 200 | Excel Starter Pack for Kenyan Offices \| Office Manager | Unique |
| `/resources` | 200 | Guides & Resources for Kenyan Offices \| Office Manager | Unique |
| `/llms.txt` | 200 | N/A (plain-text resource) | N/A (plain-text resource) |
| `/cookie-policy` | 200 | Cookie Policy — Office Manager | Unique |
| `/terms` | 200 | Terms & Conditions — Office Manager | Unique |
| `/privacy` | 200 | Privacy Policy — Office Manager | Unique |
| `/solutions/payroll` | 200 | Payroll — Office Manager | Unique |
| `/solutions/leave` | 200 | Leave Management — Office Manager | Unique |
| `/solutions/petty-cash` | 200 | Petty Cash — Office Manager | Unique |
| `/solutions/car-logs` | 200 | Car Logs — Office Manager | Unique |
| `/solutions/meetings` | 200 | Meetings & AI Minutes — Office Manager | Unique |
| `/solutions/invoicing` | 200 | Invoicing & Bills — Office Manager | Unique |
| `/solutions/accounting` | 200 | Accounting & Ledgers — Office Manager | Unique |
| `/solutions/legal-compliance` | 200 | Legal Compliance (LCMS) — Office Manager | Unique |
| `/solutions/etims` | 200 | KRA eTIMS e-Invoicing — Office Manager | Unique |
| `/solutions/attendance` | 200 | Attendance & Time Clock — Office Manager | Unique |
| `/solutions/visitors` | 200 | Visitor Management — Office Manager | Unique |
| `/solutions/assets` | 200 | Asset Register & Custody — Office Manager | Unique |
| `/solutions/documents` | 200 | Document Management — Office Manager | Unique |
| `/solutions/crm` | 200 | CRM & Sales Pipeline — Office Manager | Unique |
| `/solutions/tasks` | 200 | Tasks & Accountability — Office Manager | Unique |
| `/solutions/healthcare` | 200 | Clinics & Patient Consultations — Office Manager | Unique |
| `/industries/retail` | 200 | Retail & shops Software in Kenya \| Office Manager | Unique |
| `/industries/logistics` | 200 | Logistics & fleet Software in Kenya \| Office Manager | Unique |
| `/industries/clinics` | 200 | Clinics & health centres Software in Kenya \| Office Manager | Unique |
| `/industries/ngos` | 200 | NGOs & non-profits Software in Kenya \| Office Manager | Unique |
| `/industries/professional-services` | 200 | Professional services Software in Kenya \| Office Manager | Unique |
| `/resources/payroll-kenya-guide` | 200 | How to Run Payroll in Kenya: A Practical Guide for SMEs \| Office Manager | Unique |
| `/resources/kra-etims-checklist` | 200 | KRA eTIMS Invoice Checklist for Kenyan SMEs \| Office Manager | Unique |
| `/resources/excel-import-guide` | 200 | How to Move Your Excel Records Into Office Manager \| Office Manager | Unique |
| `/resources/leave-policy-guide` | 200 | Leave Management Policy Basics for Kenyan SMEs \| Office Manager | Unique |
| `/resources/office-management-software-checklist` | 200 | How to Choose Office Management Software in Kenya: A Buyer's Checklist \| Office Manager | Unique |
| `/resources/spreadsheets-vs-office-software` | 200 | Spreadsheets vs Office Management Software: What Changes? \| Office Manager | Unique |
| `/resources/patient-register-excel-template` | 200 | How to Build a Patient Register in Excel \| Office Manager | Unique |

## 4. Redirect chains

| Start URL | Chain | Result |
|---|---|---|
| `http://officemanager.pigiecore.co.ke/` | `308 Permanent Redirect` → `https://officemanager.pigiecore.co.ke/` → `200 OK` | HTTPS redirect works; one redirect hop |
| `https://www.officemanager.pigiecore.co.ke/` | DNS did not resolve (`curl: (6) Could not resolve host`) | **No www redirect exists** |
| `http://www.officemanager.pigiecore.co.ke/` | DNS did not resolve (`curl: (6) Could not resolve host`) | **No www redirect exists** |

Conclusion: HTTP-to-HTTPS redirection is configured correctly. The `www` hostname is not configured in DNS, so it cannot redirect.

## 5. Server-side rendering check

Raw production HTML was fetched without executing JavaScript. The full body copy was present.

| Page | HTTP | Raw HTML size | `<h1>` found in source | Copy check |
|---|---:|---:|---|---|
| `/` | 200 | 200,685 bytes | Run your whole office from one secure workspace | Homepage hero, LCMS section and FAQ copy present |
| `/solutions/payroll` | 200 | 50,173 bytes | Payroll | Payroll tagline and feature copy present |
| `/solutions/legal-compliance` | 200 | 47,697 bytes | Legal Compliance (LCMS) | LCMS tagline and obligations feature copy present |

Specific strings confirmed in the server-rendered homepage HTML:

- “Run your whole office”
- “Legal compliance that lives with the rest of your office”
- “Frequently asked questions”

Specific strings confirmed on `/solutions/payroll`:

- “KRA-compliant payroll in minutes, not days”
- “Automatic PAYE, NSSF, SHIF and Housing Levy calculation”

Specific strings confirmed on `/solutions/legal-compliance`:

- “Obligations, policies, evidence and audits in one workspace”
- “Legal obligations register with legal source”

## Summary

| Check | Baseline |
|---|---|
| Homepage mobile LCP | 3.24 s |
| Homepage mobile INP | Not available in lab |
| Homepage mobile CLS | 0 |
| Homepage mobile TBT | 344 ms |
| Payroll mobile LCP | 1.83 s |
| Payroll mobile INP | Not available in lab |
| Payroll mobile CLS | 0 |
| Payroll mobile TBT | 988 ms |
| Homepage DOM elements | 1,221 |
| Sitemap routes | 41 |
| Sitemap non-200 routes | 0 |
| Missing HTML titles/descriptions | 0 |
| Duplicate HTML titles/descriptions | 0 |
| HTTP → HTTPS redirect | Working, one hop |
| www redirect | Not configured; DNS does not resolve |
| Server-side rendering | Confirmed on homepage, payroll and LCMS solution pages |
