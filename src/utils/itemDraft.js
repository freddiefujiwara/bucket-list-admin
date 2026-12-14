import { formatDateInputValue } from './formatters';

export const createItemDraft = (item) => ({
  title: item?.title ?? '',
  category: item?.category ?? '',
  targetAge: item?.targetAge ?? 50,
  note: item?.note ?? '',
  nextAction: item?.nextAction ?? '',
  progress: item?.progress ?? '',
  status: item?.status ?? '',
  imageUrl: item?.imageUrl ?? '',
  completed: item?.completed ?? false,
  completedDate: formatDateInputValue(item?.completedAt)
});

export const toItemPayload = (form, item) => {
  const payload = {
    title: form.title,
    category: form.category,
    target_age: form.targetAge,
    note: form.note,
    next_action: form.nextAction,
    progress: form.progress,
    status: form.completed ? '' : form.status,
    image_url: form.imageUrl,
    completed: form.completed
  };
  if (item !== null) {
    payload.id = item.id;
  }
  if (form.completed && form.completedDate) {
    payload.completed_at = new Date(`${form.completedDate}T00:00:00+09:00`).toISOString();
  }
  return payload;
};
