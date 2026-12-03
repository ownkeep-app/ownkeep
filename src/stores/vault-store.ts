/**
 * The vault store: the frontend's view of the (Rust-owned) vault, plus the unlock lifecycle.
 *
 * All secrets stay in Rust; this store holds the non-secret model projection and orchestrates the
 * Tauri commands via `@/vault/api`. Pure model transforms live in `@/vault/model` (unit-tested);
 * this store is the thin IPC/state-transition layer.
 */

import { create } from "zustand";

import { snoozedUntil } from "@/lib/backup-reminder";
import { MODULES } from "@/modules/registry";
import { commandEntries } from "@/modules/commands/logic";
import {
  COMMANDS_MODULE_ID,
  type CommandEntry,
} from "@/modules/commands/types";
import { passwordEntries } from "@/modules/passwords/logic";
import {
  PASSWORDS_MODULE_ID,
  type PasswordEntry,
} from "@/modules/passwords/types";
import { subscriptionEntries } from "@/modules/subscriptions/logic";
import {
  SUBSCRIPTIONS_MODULE_ID,
  type SubscriptionEntry,
} from "@/modules/subscriptions/types";
import { financeSnapshots } from "@/modules/finance/logic";
import { FINANCE_MODULE_ID, type Snapshot } from "@/modules/finance/types";
import { todoEntries, toggleTodoDoneState } from "@/modules/todos/logic";
import { TODOS_MODULE_ID, type TodoEntry } from "@/modules/todos/types";
import { noteEntries } from "@/modules/notes/logic";
import { NOTES_MODULE_ID, type NoteEntry } from "@/modules/notes/types";
import { trackedEvents } from "@/modules/events/logic";
import { EVENTS_MODULE_ID, type TrackedEvent } from "@/modules/events/types";
import {
  fileEntries,
  fileEntryFromImport,
  maxFileSizeBytes,
} from "@/modules/files/logic";
import { FILES_MODULE_ID, type FileEntry } from "@/modules/files/types";
import { insurancePolicies } from "@/modules/insurance/logic";
import {
  type BirthDates,
  INSURANCE_MODULE_ID,
  type InsurancePolicy,
} from "@/modules/insurance/types";
import {
  type BiometricStatus,
  type EmergencyKit,
  type ImportOutcome,
  vaultApi,
} from "@/vault/api";
import {
  abandonedVaultBackupName,
  preMigrationBackupName,
  preRestoreBackupName,
  prepareVaultModel,
  vaultBackupName,
  VaultCompatibilityError,
  type MigrationPlan,
} from "@/vault/migrations";
import {
  ensureModuleDefaults,
  parseVaultJson,
  recordFrecency,
  setModuleEnabled,
  setModuleSearchable,
  setModuleSettings,
  withManualOrder,
  withUpdatedAt,
  type VaultSettings,
  type VaultModel,
} from "@/vault/model";
import { defaultCategory } from "@/vault/taxonomy";

export type VaultStatus =
  | "loading"
  | "onboarding"
  | "locked"
  | "unlocked"
  | "reset"
  | "migration"
  | "incompatible";

type PostMigrationStatus = "unlocked" | "reset";
type SettingsPatch = Partial<Omit<VaultSettings, "modules">>;

interface VaultState {
  status: VaultStatus;
  model: VaultModel | null;
  migration: MigrationPlan | null;
  postMigrationStatus: PostMigrationStatus;
  incompatibleMessage: string | null;
  /** The one-time Emergency Kit to show after onboarding/regenerate (§4.6); null otherwise. */
  pendingKit: EmergencyKit | null;
  busy: boolean;
  error: string | null;

  init: () => Promise<void>;
  create: (password: string) => Promise<EmergencyKit>;
  unlock: (password: string) => Promise<void>;
  unlockRecovery: (code: string) => Promise<void>;
  unlockBiometric: () => Promise<void>;
  biometricStatus: () => Promise<BiometricStatus>;
  enableBiometric: () => Promise<void>;
  disableBiometric: () => Promise<void>;
  reenrollBiometric: () => Promise<void>;
  changeMaster: (newPassword: string) => Promise<void>;
  lock: () => Promise<void>;
  setAutoLock: (minutes: number) => Promise<void>;
  updateSettings: (patch: SettingsPatch) => Promise<void>;
  acceptMigration: () => Promise<void>;
  backupVault: () => Promise<string | null>;
  /** The reminder's "Later": hide it for a while (spec §11). */
  snoozeBackupReminder: () => Promise<void>;
  backupMigrationAndQuit: () => Promise<void>;
  restoreVaultWithPassword: (password: string) => Promise<string | null>;
  restoreVaultWithRecovery: (code: string) => Promise<string | null>;
  eraseVaultAndStartFresh: () => Promise<void>;
  /** Save a copy of the locked vault, then erase it and return to onboarding. */
  backupLockedVaultAndStartFresh: () => Promise<string | null>;
  quitApp: () => Promise<void>;
  save: (next: VaultModel) => Promise<void>;
  toggleModule: (id: string, enabled: boolean) => Promise<void>;
  toggleModuleSearchable: (id: string, searchable: boolean) => Promise<void>;
  recordUse: (id: string) => Promise<void>;
  savePassword: (entry: PasswordEntry) => Promise<void>;
  deletePassword: (id: string) => Promise<void>;
  saveCommand: (entry: CommandEntry) => Promise<void>;
  deleteCommand: (id: string) => Promise<void>;
  saveTodo: (entry: TodoEntry) => Promise<void>;
  deleteTodo: (id: string) => Promise<void>;
  toggleTodoDone: (id: string) => Promise<void>;
  saveNote: (entry: NoteEntry) => Promise<void>;
  deleteNote: (id: string) => Promise<void>;
  saveEvent: (entry: TrackedEvent) => Promise<void>;
  deleteEvent: (id: string) => Promise<void>;
  /** Add files through the native picker into a folder (`""` for none); null if the dialog was dismissed. */
  importFiles: (
    folder: string,
  ) => Promise<
    (Omit<ImportOutcome, "imported"> & { entries: FileEntry[] }) | null
  >;
  /** Save a module's items in the order the user dragged them into. */
  reorderItems: (moduleId: string, items: unknown[]) => Promise<void>;
  saveFile: (entry: FileEntry) => Promise<void>;
  deleteFile: (id: string) => Promise<void>;
  updateFilesSettings: (patch: { maxFileSizeMb: number }) => Promise<void>;
  saveInsurancePolicy: (entry: InsurancePolicy) => Promise<void>;
  deleteInsurancePolicy: (id: string) => Promise<void>;
  /** Replace the policy slice and birth dates in one save (JSON import). */
  importInsurance: (
    policies: InsurancePolicy[],
    birthDates: BirthDates,
  ) => Promise<void>;
  updateInsuranceSettings: (patch: {
    birthDates?: BirthDates;
    companyOptions?: string[];
    kindOptions?: string[];
    channelOptions?: string[];
  }) => Promise<void>;
  saveSubscription: (entry: SubscriptionEntry) => Promise<void>;
  deleteSubscription: (id: string) => Promise<void>;
  saveSnapshot: (entry: Snapshot) => Promise<void>;
  deleteSnapshot: (id: string) => Promise<void>;
  updateFinanceSettings: (patch: {
    baseCurrency?: string;
    fxRates?: Record<string, number>;
    holderOptions?: string[];
    categoryOptions?: string[];
  }) => Promise<void>;
  copySecret: (id: string, field: string) => Promise<void>;
  revealSecret: (id: string, field: string) => Promise<void>;
  regenerateRecovery: () => Promise<EmergencyKit>;
  dismissKit: () => void;
}

const now = () => new Date().toISOString();

function storedPolicies(model: VaultModel): InsurancePolicy[] {
  const slice = model.modules[INSURANCE_MODULE_ID];
  return insurancePolicies(Array.isArray(slice) ? slice : []);
}

/** Load the model from Rust, hydrate defaults, and compute any pending migration. */
async function loadModel(): Promise<{
  model: VaultModel;
  migration: MigrationPlan | null;
}> {
  const json = await vaultApi.getVault();
  return prepareVaultModel(parseVaultJson(json, now()), MODULES);
}

/**
 * Push the vault's auto-lock preference to the Rust session so the idle timer matches the stored
 * setting (spec §4.3) — the session otherwise starts on its default timeout each launch. Fire-and-
 * forget: a failed sync only means the default timeout stays in effect, never a data problem.
 */
function syncRuntimeSettings(model: VaultModel): void {
  void vaultApi.setAutoLock(model.settings.autoLockMinutes);
  void vaultApi.setHotkeys(
    model.settings.globalHotkey,
    model.settings.dashboardHotkey,
  );
}

async function saveThenReloadProjection(
  next: VaultModel,
  set: (state: Partial<VaultState>) => void,
): Promise<void> {
  const stamped = withUpdatedAt(next, now());
  await vaultApi.saveVault(JSON.stringify(stamped));
  const loaded = await loadModel();
  set({ model: loaded.model, migration: loaded.migration });
}

type SetState = (state: Partial<VaultState>) => void;
type GetState = () => VaultState;

/**
 * Note that the vault on disk is now safely copied elsewhere, for the backup reminder (spec §11). A
 * failure here must not fail the backup or restore that already succeeded: at worst, the reminder
 * shows up once more than it should.
 */
async function recordBackup(get: GetState): Promise<void> {
  const model = get().model;
  if (!model) return;
  const settings = {
    ...model.settings,
    lastBackupAt: now(),
    backupReminderSnoozedUntil: undefined,
  };
  await get()
    .save({ ...model, settings })
    .catch(() => {});
}

/** Restore a chosen backup, then load it. Works from Settings and, with no vault yet, from first run. */
async function runRestore(
  set: SetState,
  get: GetState,
  restore: (preRestoreName: string) => Promise<string | null>,
): Promise<string | null> {
  set({ busy: true, error: null });
  try {
    const restoredPath = await restore(preRestoreBackupName(new Date()));
    if (!restoredPath) return null;

    const loaded = await loadModel();
    syncRuntimeSettings(loaded.model);
    set({
      status: loaded.migration ? "migration" : "unlocked",
      model: loaded.model,
      migration: loaded.migration,
      postMigrationStatus: "unlocked",
      incompatibleMessage: null,
      pendingKit: null,
    });
    // This vault now matches a backup the user holds. A migration writes its own version first.
    if (!loaded.migration) await recordBackup(get);
    return restoredPath;
  } catch (e) {
    if (e instanceof VaultCompatibilityError) {
      await vaultApi.lock();
      set({
        status: "incompatible",
        model: null,
        migration: null,
        incompatibleMessage: e.message,
        error: null,
      });
      return null;
    }
    set({ error: String(e) });
    throw e;
  } finally {
    set({ busy: false });
  }
}

export const useVaultStore = create<VaultState>((set, get) => ({
  status: "loading",
  model: null,
  migration: null,
  postMigrationStatus: "unlocked",
  incompatibleMessage: null,
  pendingKit: null,
  busy: false,
  error: null,

  init: async () => {
    try {
      if (await vaultApi.isUnlocked()) {
        const loaded = await loadModel();
        syncRuntimeSettings(loaded.model);
        set({
          status: loaded.migration ? "migration" : "unlocked",
          model: loaded.model,
          migration: loaded.migration,
          postMigrationStatus: "unlocked",
          incompatibleMessage: null,
          error: null,
        });
      } else if (await vaultApi.vaultExists()) {
        // Pre-unlock check (spec §11.2 step 1): refuse a too-new container before the lock screen.
        const incompatibility = await vaultApi.vaultIncompatibility();
        set(
          incompatibility
            ? {
                status: "incompatible",
                model: null,
                migration: null,
                incompatibleMessage: incompatibility,
                error: null,
              }
            : {
                status: "locked",
                model: null,
                migration: null,
                incompatibleMessage: null,
                error: null,
              },
        );
      } else {
        set({
          status: "onboarding",
          model: null,
          migration: null,
          incompatibleMessage: null,
          error: null,
        });
      }
    } catch (e) {
      if (e instanceof VaultCompatibilityError) {
        await vaultApi.lock();
        set({
          status: "incompatible",
          model: null,
          migration: null,
          incompatibleMessage: e.message,
          error: null,
        });
        return;
      }
      set({ error: String(e) });
    }
  },

  create: async (password) => {
    set({ busy: true, error: null });
    try {
      const kit = await vaultApi.createVault(password);
      // Persist a default model immediately so settings exist right after onboarding.
      const model = ensureModuleDefaults(parseVaultJson("{}", now()), MODULES);
      await vaultApi.saveVault(JSON.stringify(model));
      syncRuntimeSettings(model);
      set({
        status: "unlocked",
        model,
        migration: null,
        incompatibleMessage: null,
        pendingKit: kit,
      });
      return kit;
    } finally {
      set({ busy: false });
    }
  },

  unlock: async (password) => {
    set({ busy: true, error: null });
    try {
      await vaultApi.unlock(password);
      const loaded = await loadModel();
      syncRuntimeSettings(loaded.model);
      set({
        status: loaded.migration ? "migration" : "unlocked",
        model: loaded.model,
        migration: loaded.migration,
        postMigrationStatus: "unlocked",
        incompatibleMessage: null,
      });
    } catch (e) {
      if (e instanceof VaultCompatibilityError) {
        await vaultApi.lock();
        set({
          status: "incompatible",
          model: null,
          migration: null,
          incompatibleMessage: e.message,
          error: null,
        });
        return;
      }
      set({ error: String(e) });
      throw e;
    } finally {
      set({ busy: false });
    }
  },

  unlockRecovery: async (code) => {
    set({ busy: true, error: null });
    try {
      await vaultApi.unlockRecovery(code);
      const loaded = await loadModel();
      syncRuntimeSettings(loaded.model);
      // §4.1 path B: a recovery unlock forces the user to set a new master password next.
      set({
        status: loaded.migration ? "migration" : "reset",
        model: loaded.model,
        migration: loaded.migration,
        postMigrationStatus: "reset",
        incompatibleMessage: null,
      });
    } catch (e) {
      if (e instanceof VaultCompatibilityError) {
        await vaultApi.lock();
        set({
          status: "incompatible",
          model: null,
          migration: null,
          incompatibleMessage: e.message,
          error: null,
        });
        return;
      }
      set({ error: String(e) });
      throw e;
    } finally {
      set({ busy: false });
    }
  },

  unlockBiometric: async () => {
    // Unlock path C (spec §4.7): Touch ID releases the biometric KEK inside Rust. Mirrors `unlock`;
    // the master password and recovery code stay available if this is canceled or fails.
    set({ busy: true, error: null });
    try {
      await vaultApi.unlockBiometric();
      const loaded = await loadModel();
      syncRuntimeSettings(loaded.model);
      set({
        status: loaded.migration ? "migration" : "unlocked",
        model: loaded.model,
        migration: loaded.migration,
        postMigrationStatus: "unlocked",
        incompatibleMessage: null,
      });
    } catch (e) {
      if (e instanceof VaultCompatibilityError) {
        await vaultApi.lock();
        set({
          status: "incompatible",
          model: null,
          migration: null,
          incompatibleMessage: e.message,
          error: null,
        });
        return;
      }
      set({ error: String(e) });
      throw e;
    } finally {
      set({ busy: false });
    }
  },

  biometricStatus: async () => vaultApi.biometricStatus(),

  enableBiometric: async () => {
    await vaultApi.enableBiometric();
  },

  disableBiometric: async () => {
    await vaultApi.disableBiometric();
  },

  reenrollBiometric: async () => {
    await vaultApi.reenrollBiometric();
  },

  changeMaster: async (newPassword) => {
    await vaultApi.changeMaster(newPassword);
    set({ status: "unlocked" });
  },

  lock: async () => {
    await vaultApi.lock();
    set({
      status: "locked",
      model: null,
      migration: null,
      incompatibleMessage: null,
      pendingKit: null,
      error: null,
    });
  },

  setAutoLock: async (minutes) => {
    const model = get().model;
    if (!model) return;
    // Persist the preference in the vault, then push it to the live Rust idle timer (spec §4.3/§9).
    await get().save({
      ...model,
      settings: { ...model.settings, autoLockMinutes: minutes },
    });
    await vaultApi.setAutoLock(minutes);
  },

  updateSettings: async (patch) => {
    const model = get().model;
    if (!model) return;
    await get().save({
      ...model,
      settings: { ...model.settings, ...patch },
    });
    if (patch.autoLockMinutes !== undefined) {
      await vaultApi.setAutoLock(patch.autoLockMinutes);
    }
    if (
      patch.globalHotkey !== undefined ||
      patch.dashboardHotkey !== undefined
    ) {
      const nextSettings = { ...model.settings, ...patch };
      await vaultApi.setHotkeys(
        nextSettings.globalHotkey,
        nextSettings.dashboardHotkey,
      );
    }
  },

  acceptMigration: async () => {
    const { migration, postMigrationStatus } = get();
    if (!migration) return;

    set({ busy: true, error: null });
    try {
      await vaultApi.backupVault(
        preMigrationBackupName(
          migration.fromAppVersion,
          migration.toAppVersion,
          new Date(),
        ),
      );
      const stamped = withUpdatedAt(migration.migratedModel, now());
      await vaultApi.saveVault(JSON.stringify(stamped));
      syncRuntimeSettings(stamped);
      set({
        status: postMigrationStatus,
        model: stamped,
        migration: null,
        incompatibleMessage: null,
      });
    } catch (e) {
      set({ error: String(e) });
      throw e;
    } finally {
      set({ busy: false });
    }
  },

  snoozeBackupReminder: async () => {
    await get().updateSettings({
      backupReminderSnoozedUntil: snoozedUntil(new Date()),
    });
  },

  backupVault: async () => {
    const model = get().model;
    if (!model) return null;

    set({ busy: true, error: null });
    try {
      const path = await vaultApi.backupVaultToChosenLocation(
        vaultBackupName(model.meta.appVersion, new Date()),
      );
      if (path) await recordBackup(get);
      return path;
    } catch (e) {
      set({ error: String(e) });
      throw e;
    } finally {
      set({ busy: false });
    }
  },

  backupMigrationAndQuit: async () => {
    const migration = get().migration;
    if (!migration) return;

    set({ busy: true, error: null });
    try {
      const backupPath = await vaultApi.backupVaultToChosenLocation(
        vaultBackupName(migration.fromAppVersion, new Date()),
      );
      if (backupPath) {
        await vaultApi.quitApp();
      }
    } catch (e) {
      set({ error: String(e) });
      throw e;
    } finally {
      set({ busy: false });
    }
  },

  restoreVaultWithPassword: (password) =>
    runRestore(set, get, (preRestoreName) =>
      vaultApi.restoreVaultFromChosenLocationWithPassword(
        password,
        preRestoreName,
      ),
    ),

  restoreVaultWithRecovery: (code) =>
    runRestore(set, get, (preRestoreName) =>
      vaultApi.restoreVaultFromChosenLocationWithRecovery(code, preRestoreName),
    ),

  eraseVaultAndStartFresh: async () => {
    set({ busy: true, error: null });
    try {
      await vaultApi.eraseVault();
      set({
        status: "onboarding",
        model: null,
        migration: null,
        incompatibleMessage: null,
        pendingKit: null,
      });
    } catch (e) {
      set({ error: String(e) });
      throw e;
    } finally {
      set({ busy: false });
    }
  },

  backupLockedVaultAndStartFresh: async () => {
    set({ busy: true, error: null });
    try {
      const backupPath = await vaultApi.backupVaultToChosenLocation(
        abandonedVaultBackupName(new Date()),
      );
      if (!backupPath) return null;

      await vaultApi.eraseVault();
      set({
        status: "onboarding",
        model: null,
        migration: null,
        incompatibleMessage: null,
        pendingKit: null,
      });
      return backupPath;
    } catch (e) {
      set({ error: String(e) });
      throw e;
    } finally {
      set({ busy: false });
    }
  },

  quitApp: async () => {
    await vaultApi.quitApp();
  },

  save: async (next) => {
    const stamped = withUpdatedAt(next, now());
    // Show the change at once: the encrypted write re-seals the whole vault (photos and PDFs
    // included), so waiting for it made every edit feel slow. If the write fails, reload what the
    // Rust core actually holds so the screen never shows unsaved data, then let the caller report.
    set({ model: stamped });
    try {
      await vaultApi.saveVault(JSON.stringify(stamped));
    } catch (error) {
      const loaded = await loadModel();
      set({ model: loaded.model, migration: loaded.migration });
      throw error;
    }
  },

  toggleModule: async (id, enabled) => {
    const model = get().model;
    if (!model) return;
    await get().save(setModuleEnabled(model, id, enabled));
  },

  toggleModuleSearchable: async (id, searchable) => {
    const model = get().model;
    if (!model) return;
    await get().save(setModuleSearchable(model, id, searchable));
  },

  recordUse: async (id) => {
    // Bump the item's frecency after a command-bar action so repeats rank higher (spec §7.2).
    const model = get().model;
    if (!model) return;
    await get().save(recordFrecency(model, id, now()));
  },

  savePassword: async (entry) => {
    const model = get().model;
    if (!model) return;
    const current = passwordEntries(
      Array.isArray(model.modules[PASSWORDS_MODULE_ID])
        ? model.modules[PASSWORDS_MODULE_ID]
        : [],
    );
    const exists = current.some((item) => item.id === entry.id);
    const nextItems = exists
      ? current.map((item) => (item.id === entry.id ? entry : item))
      : [...current, entry];
    await saveThenReloadProjection(
      {
        ...model,
        modules: { ...model.modules, [PASSWORDS_MODULE_ID]: nextItems },
      },
      set,
    );
  },

  deletePassword: async (id) => {
    const model = get().model;
    if (!model) return;
    const current = passwordEntries(
      Array.isArray(model.modules[PASSWORDS_MODULE_ID])
        ? model.modules[PASSWORDS_MODULE_ID]
        : [],
    );
    await saveThenReloadProjection(
      {
        ...model,
        modules: {
          ...model.modules,
          [PASSWORDS_MODULE_ID]: current.filter((item) => item.id !== id),
        },
      },
      set,
    );
  },

  saveCommand: async (entry) => {
    const model = get().model;
    if (!model) return;
    const current = commandEntries(
      Array.isArray(model.modules[COMMANDS_MODULE_ID])
        ? model.modules[COMMANDS_MODULE_ID]
        : [],
    );
    const exists = current.some((item) => item.id === entry.id);
    const nextItems = exists
      ? current.map((item) => (item.id === entry.id ? entry : item))
      : [entry, ...current];
    await saveThenReloadProjection(
      {
        ...model,
        modules: { ...model.modules, [COMMANDS_MODULE_ID]: nextItems },
      },
      set,
    );
  },

  deleteCommand: async (id) => {
    const model = get().model;
    if (!model) return;
    const current = commandEntries(
      Array.isArray(model.modules[COMMANDS_MODULE_ID])
        ? model.modules[COMMANDS_MODULE_ID]
        : [],
    );
    await saveThenReloadProjection(
      {
        ...model,
        modules: {
          ...model.modules,
          [COMMANDS_MODULE_ID]: current.filter((item) => item.id !== id),
        },
      },
      set,
    );
  },

  saveTodo: async (entry) => {
    const model = get().model;
    if (!model) return;
    const current = todoEntries(
      Array.isArray(model.modules[TODOS_MODULE_ID])
        ? model.modules[TODOS_MODULE_ID]
        : [],
    );
    const exists = current.some((item) => item.id === entry.id);
    const nextItems = exists
      ? current.map((item) => (item.id === entry.id ? entry : item))
      : [...current, entry];
    await saveThenReloadProjection(
      {
        ...model,
        modules: { ...model.modules, [TODOS_MODULE_ID]: nextItems },
      },
      set,
    );
  },

  deleteTodo: async (id) => {
    const model = get().model;
    if (!model) return;
    const current = todoEntries(
      Array.isArray(model.modules[TODOS_MODULE_ID])
        ? model.modules[TODOS_MODULE_ID]
        : [],
    );
    await saveThenReloadProjection(
      {
        ...model,
        modules: {
          ...model.modules,
          [TODOS_MODULE_ID]: current.filter((item) => item.id !== id),
        },
      },
      set,
    );
  },

  toggleTodoDone: async (id) => {
    const model = get().model;
    if (!model) return;
    const current = todoEntries(
      Array.isArray(model.modules[TODOS_MODULE_ID])
        ? model.modules[TODOS_MODULE_ID]
        : [],
    );
    const nextItems = current.map((item) =>
      item.id === id ? toggleTodoDoneState(item, now()) : item,
    );
    // Persist the toggled slice directly (no getVault round-trip) so the Dashboard checkbox
    // updates immediately; todos have no secret fields that need a redacted reload.
    await get().save({
      ...model,
      modules: { ...model.modules, [TODOS_MODULE_ID]: nextItems },
    });
  },

  saveNote: async (entry) => {
    const model = get().model;
    if (!model) return;
    const current = noteEntries(
      Array.isArray(model.modules[NOTES_MODULE_ID])
        ? model.modules[NOTES_MODULE_ID]
        : [],
    );
    const exists = current.some((item) => item.id === entry.id);
    const nextItems = exists
      ? current.map((item) => (item.id === entry.id ? entry : item))
      : [entry, ...current];
    // Notes have no secret fields — persist the slice directly so Markdown body is kept
    // exactly as edited (no getVault projection round-trip).
    await get().save({
      ...model,
      modules: { ...model.modules, [NOTES_MODULE_ID]: nextItems },
    });
  },

  deleteNote: async (id) => {
    const model = get().model;
    if (!model) return;
    const current = noteEntries(
      Array.isArray(model.modules[NOTES_MODULE_ID])
        ? model.modules[NOTES_MODULE_ID]
        : [],
    );
    await get().save({
      ...model,
      modules: {
        ...model.modules,
        [NOTES_MODULE_ID]: current.filter((item) => item.id !== id),
      },
    });
  },

  saveEvent: async (entry) => {
    const model = get().model;
    if (!model) return;
    const current = trackedEvents(
      Array.isArray(model.modules[EVENTS_MODULE_ID])
        ? model.modules[EVENTS_MODULE_ID]
        : [],
    );
    const exists = current.some((item) => item.id === entry.id);
    const nextItems = exists
      ? current.map((item) => (item.id === entry.id ? entry : item))
      : [entry, ...current];
    // Events have no secret fields — persist the slice directly (images included) rather than
    // re-reading the whole projection after every tracked day.
    await get().save({
      ...model,
      modules: { ...model.modules, [EVENTS_MODULE_ID]: nextItems },
    });
  },

  deleteEvent: async (id) => {
    const model = get().model;
    if (!model) return;
    const current = trackedEvents(
      Array.isArray(model.modules[EVENTS_MODULE_ID])
        ? model.modules[EVENTS_MODULE_ID]
        : [],
    );
    await get().save({
      ...model,
      modules: {
        ...model.modules,
        [EVENTS_MODULE_ID]: current.filter((item) => item.id !== id),
      },
    });
  },

  importFiles: async (folder) => {
    const before = get().model;
    if (!before) return null;
    const outcome = await vaultApi.importFiles(
      maxFileSizeBytes(before.settings),
    );
    if (!outcome) return null;

    const { imported, ...rest } = outcome;
    const entries = imported.map((file) =>
      fileEntryFromImport(
        file,
        new Date(),
        defaultCategory(before.settings),
        folder,
      ),
    );
    // Re-read the model: a long import may have let other changes land since it started.
    const model = get().model;
    if (model && entries.length > 0) {
      try {
        await get().save({
          ...model,
          modules: {
            ...model.modules,
            [FILES_MODULE_ID]: [
              ...entries,
              ...fileEntries(
                Array.isArray(model.modules[FILES_MODULE_ID])
                  ? model.modules[FILES_MODULE_ID]
                  : [],
              ),
            ],
          },
        });
      } catch (error) {
        // No metadata was saved for these, so nothing would ever find their blobs again.
        await Promise.allSettled(
          entries.map((entry) => vaultApi.deleteFile(entry.id)),
        );
        throw error;
      }
    }
    return { ...rest, entries };
  },

  reorderItems: async (moduleId, items) => {
    const model = get().model;
    if (!model) return;
    await get().save(withManualOrder(model, moduleId, items));
  },

  saveFile: async (entry) => {
    const model = get().model;
    if (!model) return;
    const current = fileEntries(
      Array.isArray(model.modules[FILES_MODULE_ID])
        ? model.modules[FILES_MODULE_ID]
        : [],
    );
    await get().save({
      ...model,
      modules: {
        ...model.modules,
        [FILES_MODULE_ID]: current.map((item) =>
          item.id === entry.id ? entry : item,
        ),
      },
    });
  },

  deleteFile: async (id) => {
    const model = get().model;
    if (!model) return;
    const current = fileEntries(
      Array.isArray(model.modules[FILES_MODULE_ID])
        ? model.modules[FILES_MODULE_ID]
        : [],
    );
    // Metadata first: a blob without an entry only wastes disk, an entry without a blob is broken.
    await get().save({
      ...model,
      modules: {
        ...model.modules,
        [FILES_MODULE_ID]: current.filter((item) => item.id !== id),
      },
    });
    await vaultApi.deleteFile(id).catch(() => {});
  },

  updateFilesSettings: async (patch) => {
    const model = get().model;
    if (!model) return;
    await get().save(setModuleSettings(model, FILES_MODULE_ID, patch));
  },

  saveInsurancePolicy: async (entry) => {
    const model = get().model;
    if (!model) return;
    const current = storedPolicies(model);
    const exists = current.some((item) => item.id === entry.id);
    // Policies have no secret fields, so the slice is persisted directly, like notes.
    await get().save({
      ...model,
      modules: {
        ...model.modules,
        [INSURANCE_MODULE_ID]: exists
          ? current.map((item) => (item.id === entry.id ? entry : item))
          : [entry, ...current],
      },
    });
  },

  deleteInsurancePolicy: async (id) => {
    const model = get().model;
    if (!model) return;
    await get().save({
      ...model,
      modules: {
        ...model.modules,
        [INSURANCE_MODULE_ID]: storedPolicies(model).filter(
          (item) => item.id !== id,
        ),
      },
    });
  },

  importInsurance: async (policies, birthDates) => {
    const model = get().model;
    if (!model) return;
    const next = setModuleSettings(model, INSURANCE_MODULE_ID, { birthDates });
    await get().save({
      ...next,
      modules: { ...next.modules, [INSURANCE_MODULE_ID]: policies },
    });
  },

  updateInsuranceSettings: async (patch) => {
    const model = get().model;
    if (!model) return;
    await get().save(setModuleSettings(model, INSURANCE_MODULE_ID, patch));
  },

  saveSubscription: async (entry) => {
    const model = get().model;
    if (!model) return;
    const current = subscriptionEntries(
      Array.isArray(model.modules[SUBSCRIPTIONS_MODULE_ID])
        ? model.modules[SUBSCRIPTIONS_MODULE_ID]
        : [],
    );
    const exists = current.some((item) => item.id === entry.id);
    const nextItems = exists
      ? current.map((item) => (item.id === entry.id ? entry : item))
      : [...current, entry];
    await saveThenReloadProjection(
      {
        ...model,
        modules: { ...model.modules, [SUBSCRIPTIONS_MODULE_ID]: nextItems },
      },
      set,
    );
  },

  deleteSubscription: async (id) => {
    const model = get().model;
    if (!model) return;
    const current = subscriptionEntries(
      Array.isArray(model.modules[SUBSCRIPTIONS_MODULE_ID])
        ? model.modules[SUBSCRIPTIONS_MODULE_ID]
        : [],
    );
    await saveThenReloadProjection(
      {
        ...model,
        modules: {
          ...model.modules,
          [SUBSCRIPTIONS_MODULE_ID]: current.filter((item) => item.id !== id),
        },
      },
      set,
    );
  },

  saveSnapshot: async (entry) => {
    const model = get().model;
    if (!model) return;
    const current = financeSnapshots(
      Array.isArray(model.modules[FINANCE_MODULE_ID])
        ? model.modules[FINANCE_MODULE_ID]
        : [],
    );
    const exists = current.some((item) => item.id === entry.id);
    const nextItems = exists
      ? current.map((item) => (item.id === entry.id ? entry : item))
      : [...current, entry];
    await saveThenReloadProjection(
      {
        ...model,
        modules: { ...model.modules, [FINANCE_MODULE_ID]: nextItems },
      },
      set,
    );
  },

  deleteSnapshot: async (id) => {
    const model = get().model;
    if (!model) return;
    const current = financeSnapshots(
      Array.isArray(model.modules[FINANCE_MODULE_ID])
        ? model.modules[FINANCE_MODULE_ID]
        : [],
    );
    await saveThenReloadProjection(
      {
        ...model,
        modules: {
          ...model.modules,
          [FINANCE_MODULE_ID]: current.filter((item) => item.id !== id),
        },
      },
      set,
    );
  },

  updateFinanceSettings: async (patch) => {
    const model = get().model;
    if (!model) return;
    await get().save(setModuleSettings(model, FINANCE_MODULE_ID, patch));
  },

  copySecret: async (id, field) => {
    await vaultApi.copySecret(id, field);
  },

  revealSecret: async (id, field) => {
    await vaultApi.revealSecret(id, field);
  },

  regenerateRecovery: async () => {
    set({ busy: true, error: null });
    try {
      const kit = await vaultApi.regenerateRecovery();
      set({ pendingKit: kit });
      return kit;
    } catch (e) {
      set({ error: String(e) });
      throw e;
    } finally {
      set({ busy: false });
    }
  },

  dismissKit: () => set({ pendingKit: null }),
}));
