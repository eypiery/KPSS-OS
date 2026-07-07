import { notFound } from "next/navigation";
import { getExamFormOptions, getExamForEdit } from "../../data";
import { ExamFormClient, type ExistingExam } from "../../exam-form-client";

export default async function DenemeDuzenlePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [{ subjects, topics }, exam] = await Promise.all([getExamFormOptions(), getExamForEdit(id)]);

  if (!exam) notFound();

  const existingExam: ExistingExam = {
    ...exam,
    type: exam.type as ExistingExam["type"],
  };

  return <ExamFormClient subjects={subjects} topics={topics} defaultDate={exam.date} existingExam={existingExam} />;
}
