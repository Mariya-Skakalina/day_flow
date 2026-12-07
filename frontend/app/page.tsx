import { redirect } from "next/navigation";

export default function Home() {
  // Home Screen web apps always reopen their manifest start URL. Route that
  // launch through the protected shell so an existing session is checked
  // before deciding whether the user needs the login page.
  redirect("/my-day");
}
