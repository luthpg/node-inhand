import type { WebContainer } from '@webcontainer/api';
import { create } from 'zustand';

export type ContainerStatus = 'idle' | 'booting' | 'ready' | 'error';

interface IDEState {
  // --- WebContainer 状態 ---
  container: WebContainer | null;
  status: ContainerStatus;
  errorMessage: string | null;

  // --- アクティブプロジェクト ---
  currentProjectId: string | null;
  currentProjectName: string | null;

  // --- エディタ・ファイル状態 ---
  openFiles: string[];
  activeFilePath: string | null;
  isProjectLoaded: boolean;

  // --- プレビュー状態 ---
  previewUrl: string | null;
  showPreview: boolean;

  // --- Git管理 ---
  githubToken: string;
  gitUsername: string;
  gitEmail: string;

  // --- Actions ---
  setContainer: (container: WebContainer) => void;
  setStatus: (status: ContainerStatus, errorMessage?: string | null) => void;
  setCurrentProject: (id: string, name: string) => void;
  openFile: (filePath: string) => void;
  closeFile: (filePath: string) => void;
  setActiveFile: (filePath: string | null) => void;
  setProjectLoaded: (loaded: boolean) => void;
  setPreviewUrl: (url: string | null) => void;
  setShowPreview: (show: boolean) => void;
  resetProject: () => void;
  setGitCredentials: (credentials: {
    token?: string;
    username?: string;
    email?: string;
  }) => void;
}

export const useIDEStore = create<IDEState>((set, get) => ({
  // 初期ステート
  container: null,
  status: 'idle',
  errorMessage: null,

  currentProjectId: null,
  currentProjectName: null,

  openFiles: [],
  activeFilePath: null,
  isProjectLoaded: false,

  previewUrl: null,
  showPreview: false,

  githubToken: '',
  gitUsername: 'WebIDE User',
  gitEmail: 'user@webide.local',

  // WebContainer の設定
  setContainer: (container) => set({ container, status: 'ready' }),
  setStatus: (status, errorMessage = null) => set({ status, errorMessage }),

  // アクティブプロジェクトの設定
  setCurrentProject: (id, name) =>
    set({ currentProjectId: id, currentProjectName: name }),

  // ファイル操作
  openFile: (filePath) => {
    const { openFiles } = get();
    if (!openFiles.includes(filePath)) {
      set({
        openFiles: [...openFiles, filePath],
        activeFilePath: filePath,
      });
    } else {
      set({ activeFilePath: filePath });
    }
  },

  closeFile: (filePath) => {
    const { openFiles, activeFilePath } = get();
    const nextFiles = openFiles.filter((p) => p !== filePath);

    // 閉じられたファイルが現在アクティブだった場合、末尾のファイルをアクティブにする
    let nextActive = activeFilePath;
    if (activeFilePath === filePath) {
      nextActive =
        nextFiles.length > 0 ? nextFiles[nextFiles.length - 1] : null;
    }

    set({
      openFiles: nextFiles,
      activeFilePath: nextActive,
    });
  },

  setActiveFile: (filePath) => set({ activeFilePath: filePath }),
  setProjectLoaded: (loaded) => set({ isProjectLoaded: loaded }),

  // プレビュー操作（URLが設定された場合は自動的に showPreview を true にする）
  setPreviewUrl: (url) => set({ previewUrl: url, showPreview: !!url }),
  setShowPreview: (show) => set({ showPreview: show }),

  // プロジェクトリセット（破棄・切り替え時）
  resetProject: () =>
    set({
      currentProjectId: null,
      currentProjectName: null,
      openFiles: [],
      activeFilePath: null,
      isProjectLoaded: false,
      previewUrl: null,
      showPreview: false,
    }),

  // Git認証情報セット
  setGitCredentials: ({ token, username, email }) =>
    set((state) => ({
      githubToken: token !== undefined ? token : state.githubToken,
      gitUsername: username !== undefined ? username : state.gitUsername,
      gitEmail: email !== undefined ? email : state.gitEmail,
    })),
}));
