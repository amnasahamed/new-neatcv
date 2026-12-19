// Synthetic profiles used only to produce the public examples. No applicant data.
const samples = [
  {
    name: 'Maya Nair', role: 'Software Developer', city: 'Kochi',
    summary: 'Computer science graduate building small, reliable web tools. Comfortable writing SQL queries, testing form flows and turning a class project brief into a working app.',
    project: ['Campus Lab Booking', 'Mar 2026', 'Built a Flask and SQLite booking flow with room filters and input validation.', 'Added test cases for duplicate bookings and missing fields.'],
    experience: ['Software Development Intern', 'Jun 2025 – Aug 2025', 'Reproduced reported UI issues and documented steps for the development team.'],
    education: ['B.Sc. Computer Science', '2023 – 2026', 'Coursework: databases, software engineering and web development.'],
    skills: 'Python, JavaScript, SQL, Flask, Git, API testing'
  },
  null, // The same Maya sample compares Cobalt and Ledger without changing content.
  {
    name: 'Imran Basheer', role: 'Data Analyst', city: 'Kozhikode',
    summary: 'Commerce graduate focused on making spreadsheets useful for small teams. Builds clear dashboards and checks the quality of the source data first.',
    project: ['Stock and Sales Dashboard', 'Feb 2026', 'Cleaned a sample retail dataset and built a monthly sales summary in Power BI.', 'Used SQL to compare stock movements with reported returns.'],
    experience: ['Data Operations Intern', 'Jul 2025 – Sep 2025', 'Checked weekly tracker entries for duplicates and supported month-end data checks.'],
    education: ['B.Com. Finance', '2023 – 2026', 'Coursework: business statistics and financial reporting.'],
    skills: 'Excel, Power BI, SQL, data cleaning, pivot tables'
  },
  {
    name: 'Arun Mohan', role: 'Mechanical Engineer', city: 'Thrissur',
    summary: 'Mechanical engineering graduate interested in turning workshop constraints into clear drawings and testable designs.',
    project: ['Adjustable Workshop Fixture', 'Apr 2026', 'Modelled fixture parts in CAD and prepared an assembly drawing with key dimensions.', 'Compared two clamp positions during a supervised prototype test.'],
    experience: ['Workshop Trainee', 'Jun 2025 – Jul 2025', 'Helped record measurements and prepared maintenance checklist updates.'],
    education: ['B.Tech. Mechanical Engineering', '2022 – 2026', 'Coursework: manufacturing, machine design and quality control.'],
    skills: 'AutoCAD, CAD modelling, engineering drawings, inspection, Excel'
  },
  {
    name: 'Sara Joseph', role: 'HR Assistant', city: 'Kottayam',
    summary: 'Business graduate who enjoys keeping people processes organised, from scheduling interviews to maintaining clear, accurate onboarding records.',
    project: ['Volunteer Onboarding Tracker', 'Feb 2026', 'Built a tracker for sign-ups, orientations and role assignments.', 'Wrote a checklist so new volunteers could complete each step independently.'],
    experience: ['HR Operations Intern', 'Jul 2025 – Sep 2025', 'Scheduled interviews and updated candidate records under the coordinator’s guidance.'],
    education: ['B.B.A. Human Resource Management', '2023 – 2026', 'Coursework: recruitment, organisational behaviour and business communication.'],
    skills: 'Excel, scheduling, onboarding, record keeping, communication'
  },
  {
    name: 'Riya Thomas', role: 'Sales Associate', city: 'Kochi',
    summary: 'Retail trainee with experience helping customers compare options and keeping product information accurate.',
    project: ['Student Pop-up Shop', 'Jan 2026', 'Prepared product labels and an opening stock sheet.', 'Handled customer questions and recorded closing stock at the end of each shift.'],
    experience: ['Retail Sales Trainee', 'Jun 2025 – Aug 2025', 'Helped customers find items and checked returns with the floor supervisor.'],
    education: ['B.Com. Marketing', '2023 – 2026', 'Coursework: retail operations, merchandising and consumer behaviour.'],
    skills: 'Customer service, sales support, inventory, POS basics, Excel'
  },
  {
    name: 'Adil Kareem', role: 'Front Office Associate', city: 'Kozhikode',
    summary: 'Hospitality graduate with practical experience recording requests and making guest handovers clear at shift change.',
    project: ['Reception Handover Sheet', 'Mar 2026', 'Designed a one-page handover sheet for bookings and guest requests.', 'Revised it after practising a sample shift with classmates.'],
    experience: ['Front Desk Trainee', 'Jun 2025 – Aug 2025', 'Assisted with arrivals, updated booking notes and routed guest requests.'],
    education: ['B.Sc. Hospitality Management', '2023 – 2026', 'Coursework: front office operations and guest services.'],
    skills: 'Guest relations, booking records, hospitality, shift handover'
  },
  {
    name: 'Diya Menon', role: 'Primary School Teacher', city: 'Malappuram',
    summary: 'New teacher with classroom practice in simple activity-led lessons and short, supportive checks for understanding.',
    project: ['Reading Practice Cards', 'Apr 2026', 'Created short vocabulary and reading cards using familiar everyday examples.', 'Adjusted activity difficulty after a supervised practice lesson.'],
    experience: ['Teaching Practicum', 'Aug 2025 – Oct 2025', 'Prepared lesson plans and helped review student practice with a mentor.'],
    education: ['Diploma in Elementary Education', '2024 – 2026', 'Coursework: child development, language instruction and assessment.'],
    skills: 'Lesson planning, group activities, assessment, Google Slides'
  },
  {
    name: 'Nikhil Das', role: 'Digital Marketing Assistant', city: 'Kochi',
    summary: 'Marketing graduate who can plan simple campaigns, prepare creative briefs and organise reporting so a team can act on it.',
    project: ['Campus Event Campaign', 'Feb 2026', 'Planned a one-week post calendar and drafted copy in two formats.', 'Reported on sample link clicks and suggested clearer calls to action.'],
    experience: ['Marketing Intern', 'May 2025 – Jul 2025', 'Organised creative assets and updated a weekly campaign tracker.'],
    education: ['B.B.A. Marketing', '2023 – 2026', 'Coursework: digital marketing, market research and brand communication.'],
    skills: 'Canva, Google Sheets, content planning, analytics basics'
  },
  {
    name: 'Farah Ali', role: 'Customer Support Associate', city: 'Kannur',
    summary: 'Entry-level support candidate who writes clear replies, keeps requests organised and knows when a case needs escalation.',
    project: ['Help Centre Starter Kit', 'Mar 2026', 'Wrote sample responses for delivery, payment and account questions.', 'Mapped cases that should be handed to a supervisor.'],
    experience: ['Support Desk Trainee', 'Jul 2025 – Sep 2025', 'Logged requests, checked status updates and prepared handover notes.'],
    education: ['B.A. English', '2023 – 2026', 'Coursework: professional communication and written English.'],
    skills: 'Email support, ticket triage, spreadsheets, documentation'
  }
]

export function sampleAt(index) {
  const sample = index === 1 ? samples[0] : samples[index]
  if (!sample) throw new RangeError('No gallery sample at index ' + index)
  const { name, role, city, summary, project, experience, education, skills } = sample
  return {
    name, role, contact: city + '  |  ' + name.toLowerCase().replaceAll(' ', '.') + '@example.test',
    sections: [
      { title: 'Summary', text: summary },
      { title: 'Projects', text: '# ' + project[0] + '\n@ ' + project[1] + '\n- ' + project.slice(2).join('\n- ') },
      { title: 'Experience', text: '# ' + experience[0] + '\n@ ' + experience[1] + '\n- ' + experience[2] },
      { title: 'Education', text: '# ' + education[0] + '\n@ ' + education[1] + '\n' + education[2] },
      { title: 'Skills', text: skills },
      { title: 'Languages', text: 'Malayalam, English' },
    ],
  }
}
const palettes = [
  ['#decab6','#9d5d3b','#4b2924','#314b3f'],
  ['#d9e7de','#bc8057','#2c2929','#4b5579'],
  ['#eadbe7','#b87551','#41283a','#904c42'],
  ['#d8e1eb','#a36946','#282830','#355957'],
  ['#f4e3c2','#c99370','#643c30','#3b4c69'],
]
// Original geometric illustration generated with local SVG; never photographs of real people.
export function portraitSvg(index) {
  const [bg,skin,hair,jacket]=palettes[index % palettes.length]
  const coiffure=index % 2===0
    ? 'M69 117c-5-42 13-69 51-69 39 0 58 28 53 62-8-13-14-23-22-33-25 20-45 22-70 24l-3 34-8-13Z'
    : 'M74 115c-8-37 10-70 46-70 31 0 42 12 49 31 10 6 11 24 2 37-6-13-11-22-20-31-21 13-44 14-68 15l-5 30Z'
  return `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="280" viewBox="0 0 240 280">
    <rect width="240" height="280" fill="${bg}"/>
    <circle cx="120" cy="108" r="80" fill="#fff" opacity=".19"/>
    <path d="M-16 252c77-24 208-24 275-8v48H-16Z" fill="#293b35" opacity=".06"/>
    <path d="M23 280v-20c0-52 31-73 77-82h40c49 9 77 31 77 82v20Z" fill="${jacket}"/>
    <path d="M94 174h52l33 15-41 64h-36L61 192Z" fill="#f7efe6"/>
    <path d="M105 145h30v42c0 19-30 19-30 0Z" fill="${skin}"/>
    <path d="M112 152h23v18c-8 5-16 3-23-2Z" fill="#282626" opacity=".12"/>
    <ellipse cx="82" cy="124" rx="10" ry="14" fill="${skin}"/><ellipse cx="158" cy="124" rx="10" ry="14" fill="${skin}"/>
    <path d="M80 95c3-23 16-38 40-38 26 0 38 15 40 38v27c0 27-14 47-40 47s-40-20-40-47Z" fill="${skin}"/>
    <path d="${coiffure}" fill="${hair}"/>
    <path d="M94 113h10m31 0h10" stroke="${hair}" stroke-width="3.4" stroke-linecap="round"/>
    <circle cx="100" cy="121" r="2.7" fill="#261e20"/><circle cx="140" cy="121" r="2.7" fill="#261e20"/>
    <path d="M114 139h11m-14 9q9 6 18-1" fill="none" stroke="#532f32" stroke-opacity=".7" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M66 196 94 214l26 40 25-40 29-18" fill="none" stroke="#fff" stroke-opacity=".23" stroke-width="2"/>
  </svg>`
}
