import { redirect } from "next/navigation";

// Tasks now live inside the Content page, as its "Tasks" tab.
export default function Tasks() {
  redirect("/t/content?tab=tasks");
}
