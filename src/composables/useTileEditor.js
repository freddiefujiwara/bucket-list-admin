import { ref, watch } from 'vue';
import { runAction } from '../utils/runAction';

// Coordinates the preview → editor transition and the two dialogs' write states.
export const useTileEditor = ({ selectedTile, closeTile, createItem, updateItem, deleteItem }) => {
  const editorOpen = ref(false);
  const editorItem = ref(null);
  const editorSaving = ref(false);
  const editorError = ref('');

  const openAdd = () => {
    editorItem.value = null;
    editorError.value = '';
    editorOpen.value = true;
  };

  const openEdit = () => {
    editorItem.value = selectedTile.value;
    editorError.value = '';
    editorOpen.value = true;
    closeTile();
  };

  const closeEditor = () => {
    editorOpen.value = false;
    editorItem.value = null;
  };

  const saveEditor = async (payload) => {
    const saved = await runAction(
      editorSaving,
      editorError,
      () => (editorItem.value ? updateItem(payload) : createItem(payload)),
      '保存に失敗しました。'
    );
    if (saved) {
      closeEditor();
    }
  };

  const deleteEditor = async (id) => {
    const deleted = await runAction(
      editorSaving,
      editorError,
      () => deleteItem(id),
      '削除に失敗しました。'
    );
    if (deleted) {
      closeEditor();
    }
  };

  const modalDeleting = ref(false);
  const modalDeleteError = ref('');

  watch(selectedTile, () => {
    modalDeleteError.value = '';
  });

  const deleteFromModal = async () => {
    const deleted = await runAction(
      modalDeleting,
      modalDeleteError,
      () => deleteItem(selectedTile.value.id),
      '削除に失敗しました。'
    );
    if (deleted) {
      closeTile();
    }
  };
  return {
    editorOpen, editorItem, editorSaving,
    editorError, modalDeleting, modalDeleteError,
    openAdd, openEdit, closeEditor,
    saveEditor, deleteEditor, deleteFromModal,
  };
};
