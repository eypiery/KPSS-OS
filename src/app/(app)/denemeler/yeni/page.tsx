import { getExamFormOptions } from "../data";
import { ExamFormClient } from "../exam-form-client";

export default async function YeniDenemePage() {
  const { subjects, topics, today } = await getExamFormOptions();
  return <ExamFormClient subjects={subjects} topics={topics} defaultDate={today} />;
}
