import StudentsShell from "@/features/students/components/StudentsShell";
import "@/features/students/styles/styles.css";
import "@/features/students/styles/globals.css";
export const metadata = { title: "Student Search | Compass" };
export default function StudentsLayout({ children }: { children: React.ReactNode }) {
  return <StudentsShell>{children}</StudentsShell>;
}
