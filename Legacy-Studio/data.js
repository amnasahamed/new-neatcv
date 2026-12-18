const styles=['Harbour','Ledger','Indigo','Terra','Slate','Grove']
const fields=['Name','Target role','Location','Email','Phone','Profile','Skills','Experience','Education','Additional information']
const samples=`Aisha Rahman|Operations Analyst|Kochi, Kerala|aisha|Operations analyst with four years in retail logistics. Builds reporting tools that help warehouse teams spot delayed orders, reconcile inventory and plan dispatch shifts.|Excel, Power Query, SQL, Power BI, inventory reconciliation, capacity planning|Operations Analyst / Tideway Retail / Jul 2024 – Present
Monitor 1,200 weekly shipments across three distribution centres and flag late handovers for the dispatch leads.
Built a Power BI report that cut weekly reconciliation time from six hours to two.
Worked with shift supervisors to reduce missed pickup windows by 18% in six months.

Operations Associate / Fern Logistics / Jun 2022 – Jun 2024
Reconciled daily stock counts against purchase orders for 850 active product lines.
Introduced a shared log for damaged goods and trained eight colleagues to record returns.
Prepared monthly reports on carrier delays for the regional operations manager.|BCom, Computer Applications / Mahatma Gandhi University / 2022|Project — Built a SQL tracker for recurring delivery exceptions by postcode.
Languages — English, Malayalam and Hindi
~
Rohan Menon|Financial Accountant|Bengaluru, Karnataka|rohan|Accountant with five years of experience in monthly close, vendor payments and bank reconciliation for manufacturing companies. Comfortable explaining ledger discrepancies to procurement teams.|TallyPrime, SAP FI, GST reconciliation, accounts payable, Excel pivot tables, TDS|Financial Accountant / Oakline Components / Apr 2024 – Present
Reconcile four bank accounts and prepare month-end schedules for two business units.
Reduced overdue vendor queries from 64 to 19 by introducing weekly ageing reviews.
Match invoice records against GSTR-2B and follow up on missing entries with suppliers.

Accounts Executive / Kaveri Toolworks / Jul 2021 – Mar 2024
Processed 350 supplier invoices each month and tracked purchase order discrepancies.
Compiled audit schedules and maintained supporting documentation for fixed assets.
Built an Excel register that helped the team detect duplicate freight charges.|BCom, Finance / University of Calicut / 2021|Training — Advanced Excel for finance, 2023
Languages — English, Malayalam and Kannada
~
Meera Iyer|Frontend Developer|Chennai, Tamil Nadu|meera|Computer science graduate with six months of internship experience building responsive booking interfaces. Interested in accessibility, reliable form validation and browser performance.|TypeScript, React, HTML, CSS, REST APIs, Git, Vitest, Playwright, Figma|Frontend Intern / Banyan Labs / Jan 2026 – Jun 2026
Built reusable date and guest selectors for a travel booking application.
Added keyboard support and descriptive error messages to the checkout form.
Wrote 24 tests for cancellation and refund flows with the QA team.

Student Developer / Campus Technology Cell / Aug 2025 – Dec 2025
Created a room booking dashboard used by 12 student clubs.
Implemented conflict checks and a weekly calendar view for the faculty coordinator.
Documented setup and release steps for the next student team.|BE, Computer Science and Engineering / Anna University / 2026
CGPA 8.6 out of 10|Project — Created an offline expense tracker with CSV export and local storage.
Languages — English and Tamil
~
Kabir Shah|Territory Sales Executive|Pune, Maharashtra|kabir|Field sales executive with four years in consumer goods distribution across western Maharashtra. Experienced in launching retail territories and managing distributor relationships.|Channel sales, retailer onboarding, route planning, negotiation, Salesforce, Excel|Territory Sales Executive / Meadow Foods / May 2024 – Present
Manage 110 retail accounts and three distributor relationships across Pune.
Opened 28 active outlets in two quarters through weekly territory mapping.
Increased repeat orders by 14% by scheduling follow-ups around stock turnover.

Sales Representative / Orchard Homecare / Jul 2022 – Apr 2024
Visited 15 stores a day to review stock levels and collect replenishment orders.
Coordinated four in-store launches with merchandising and distribution teams.
Tracked competitor pricing and shared weekly summaries with the area manager.|BBA, Marketing / Savitribai Phule Pune University / 2022|Recognition — Regional sales award, second quarter of 2025
Languages — Marathi, Hindi and English
~
Nisha Thomas|Registered Nurse|Kozhikode, Kerala|nisha|Registered nurse with four years of experience in medical and surgical wards. Focused on accurate clinical documentation, patient education and clear handovers across shifts.|Patient assessment, wound care, electronic health records, infection control, discharge planning|Staff Nurse / Willow Medical Centre / Aug 2024 – Present
Provide bedside care in a 30-bed surgical ward and document changes in patient condition.
Coordinate discharge education with families and the multidisciplinary care team.
Helped introduce a handover checklist for pending investigations and follow-up care.

Junior Staff Nurse / Lakeside Hospital / Sep 2022 – Jul 2024
Recorded vital signs and escalated clinical changes to the duty physician.
Maintained patient charts and supported ward audits on infection prevention.
Assisted senior nurses with orientation for six new team members.|BSc Nursing / Kerala University of Health Sciences / 2022|Registration — Kerala Nurses and Midwives Council
Training — Basic Life Support, 2025
Languages — English and Malayalam
~
Arjun Das|Site Engineer|Hyderabad, Telangana|arjun|Civil engineer with five years on residential construction projects. Coordinates subcontractors, checks drawings and tracks quantities from foundation work through final handover.|AutoCAD, quantity estimation, BOQ preparation, site inspection, MS Project, Excel|Site Engineer / Fieldstone Homes / Mar 2024 – Present
Coordinate daily work for 45 tradespeople on a 72-unit residential project.
Review reinforcement drawings with the structural consultant before concrete pours.
Reduced material waste by 9% through weekly checks of planned and actual consumption.

Junior Engineer / Summit Civil Works / Jul 2021 – Feb 2024
Measured completed work and prepared monthly subcontractor billing statements.
Maintained test records for concrete and incoming construction materials.
Tracked snag lists and verified repairs before handing over 36 apartments.|BTech, Civil Engineering / APJ Abdul Kalam Technological University / 2021|Training — Construction planning with MS Project, 2023
Languages — English, Telugu and Malayalam`.split('~').map(s=>{let a=s.trim().split('|');a.splice(3,1,a[3]+'@example.com','+91 9XXXX XXXXX');return a})
