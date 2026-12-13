import type { RemovableRef } from '@vueuse/core';
import { useStorage } from '@vueuse/core';
import type { WalineComment } from '@waline/api';
import type { Ref } from 'vue';
import { ref } from 'vue';

export interface UserMeta {
  nick: string;
  mail: string;
  link: string;
}

export const useUserMeta = (): RemovableRef<UserMeta> =>
  useStorage<UserMeta>('WALINE_USER_META', {
    nick: '',
    mail: '',
    link: '',
  });

export const useEditor = (edit?: Pick<WalineComment, 'orig'> | null): Ref<string> => {
  if (edit) return ref(edit.orig ?? '');

  // The editor only writes public top-level drafts to storage.
  // oxlint-disable-next-line react/hooks
  return useStorage('WALINE_COMMENT_BOX_EDITOR', '');
};
