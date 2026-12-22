/**
 * The sample staff created by `pnpm db:seed`, offered on the login page during development only.
 * The password is the one the seed uses for a database on this computer.
 */
export const DEMO_PASSWORD = 'one-inbox-demo';

export const DEMO_LOGINS = [
  { email: 'ayesha.khan@staff.example', label: 'Ayesha Khan, admin (all departments)' },
  { email: 'sana.malik@staff.example', label: 'Sana Malik, Sales' },
  { email: 'faisal.iqbal@staff.example', label: 'Faisal Iqbal, Finance' },
  { email: 'hamza.riaz@staff.example', label: 'Hamza Riaz, Recovery' },
  { email: 'mariam.qureshi@staff.example', label: 'Mariam Qureshi, Customer Service' },
  { email: 'omar.farooq@staff.example', label: 'Omar Farooq, Marketing' },
  { email: 'nida.aslam@staff.example', label: 'Nida Aslam, File Transfer' },
] as const;
