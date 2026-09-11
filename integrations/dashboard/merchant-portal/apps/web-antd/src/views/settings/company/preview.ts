import type { UploadProps } from 'ant-design-vue';

import type { UploadResult } from '#/api';

import { ref } from 'vue';

export function useImagePreview() {
  function getBase64(file: File) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.addEventListener('load', () => resolve(reader.result));
      reader.addEventListener('error', (error) => reject(error));
    });
  }

  const previewVisible = ref(false);
  const previewImage = ref('');
  const previewTitle = ref('');

  const handleCancel = () => {
    previewVisible.value = false;
    previewTitle.value = '';
  };
  const handlePreview = async (
    file: NonNullable<UploadProps['fileList']>[number],
  ) => {
    console.log(file);
    // pdf直接预览
    if (file.type?.includes('application/pdf')) {
      const url = file.url || (file?.response as UploadResult)?.url || '';
      window.open(url);
      return;
    }

    if (!file.url && !file.preview) {
      file.originFileObj &&
        (file.preview = (await getBase64(file.originFileObj)) as string);
    }
    previewImage.value = file.url || file.preview || '';
    previewVisible.value = true;
    previewTitle.value =
      file.name ||
      file.url?.slice(Math.max(0, file.url.lastIndexOf('/') + 1)) ||
      '';
  };

  return {
    previewVisible,
    previewImage,
    previewTitle,
    handleCancel,
    handlePreview,
  };
}
