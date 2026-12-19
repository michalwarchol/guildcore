import { useCallback, useEffect, useState } from 'react';
import {
  useDeleteChannel,
  useDeleteSection,
  useMoveChannel,
  useRenameChannel,
  useReorderSections,
} from '../../api/channels';

const SAVE_FAILED = 'That change could not be saved.';
const CHANNEL_REMOVE_FAILED = 'Channel could not be removed.';
const SECTION_REMOVE_FAILED = 'Section could not be removed.';

export type SidebarActions = {
  actionError: string | null;
  notice: string | null;
  dismissNotice: () => void;
  moveTo: (channelId: string, sectionId: string | null) => void;
  rename: (channelId: string, name: string) => void;
  reorder: (sectionIds: string[]) => void;
  removeChannel: (channelId: string, onRemoved: () => void) => void;
  removeSection: (sectionId: string, onRemoved: () => void) => void;
  removingChannel: boolean;
  removingSection: boolean;
  /** Why the last removal failed; shown in the open remove dialog. */
  removeError: string | null;
  clearRemoveError: () => void;
};

/** Channel and section changes, with the error and notice they report. */
export function useSidebarActions(guildId: string): SidebarActions {
  const moveChannel = useMoveChannel(guildId);
  const renameChannel = useRenameChannel(guildId);
  const deleteChannel = useDeleteChannel(guildId);
  const deleteSection = useDeleteSection(guildId);
  const reorderSections = useReorderSections(guildId);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const dismissNotice = useCallback(() => setNotice(null), []);

  useEffect(() => {
    setActionError(null);
    setNotice(null);
    setRemoveError(null);
  }, [guildId]);

  function fail(): void {
    setActionError(SAVE_FAILED);
  }

  return {
    actionError,
    notice,
    dismissNotice,
    moveTo(channelId, sectionId) {
      setActionError(null);
      moveChannel.mutate({ channelId, sectionId }, { onError: fail });
    },
    rename(channelId, name) {
      setActionError(null);
      renameChannel.mutate(
        { channelId, name },
        {
          onSuccess: () => setNotice(`Channel renamed to ${name}`),
          onError: fail,
        },
      );
    },
    reorder(sectionIds) {
      setActionError(null);
      reorderSections.mutate(sectionIds, { onError: fail });
    },
    removeChannel(channelId, onRemoved) {
      setRemoveError(null);
      deleteChannel.mutate(channelId, {
        onSuccess: onRemoved,
        onError: () => setRemoveError(CHANNEL_REMOVE_FAILED),
      });
    },
    removeSection(sectionId, onRemoved) {
      setRemoveError(null);
      deleteSection.mutate(sectionId, {
        onSuccess: onRemoved,
        onError: () => setRemoveError(SECTION_REMOVE_FAILED),
      });
    },
    removingChannel: deleteChannel.isPending,
    removingSection: deleteSection.isPending,
    removeError,
    clearRemoveError: () => setRemoveError(null),
  };
}
