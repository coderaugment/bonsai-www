/**
 * LocalWorkspaceProvider — manages git worktrees for ticket isolation.
 *
 * Each ticket gets its own worktree in .worktrees/{ticketId}/ on branch ticket/{ticketId}.
 * This allows multiple agents to work on different tickets in parallel without conflicts.
 */

import * as path from "node:path";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import type { WorkspaceProvider, Workspace } from "./provider.js";
import { LocalToolExecutor } from "../tools/local-executor.js";
import {
  gitFetch,
  gitCreateBranch,
  gitWorktreeAdd,
  gitWorktreeRemove,
  gitDeleteBranch,
  gitBranchExists,
  gitGetRemote,
  gitGetCurrentBranch,
  gitConfigUser,
} from "./git-commands.js";

export interface LocalWorkspaceProviderConfig {
  /** Base directory for all projects (default: ~/.bonsai/projects) */
  basePath?: string;
}

export class LocalWorkspaceProvider implements WorkspaceProvider {
  private basePath: string;

  constructor(config: LocalWorkspaceProviderConfig = {}) {
    this.basePath =
      config.basePath ?? path.join(os.homedir(), ".bonsai", "projects");
  }

  /**
   * Resolve workspace for a project and optional ticket.
   * If ticketId is provided, creates/returns ticket worktree.
   * If no ticketId, returns main worktree.
   */
  async resolve(projectId: string, ticketId?: string): Promise<Workspace> {
    const projectPath = this.getProjectPath(projectId);

    // Verify project directory exists
    await this.ensureProjectExists(projectPath);

    const remote = await gitGetRemote(projectPath);

    // No ticketId → return main worktree
    if (!ticketId) {
      const branch = await gitGetCurrentBranch(projectPath);
      return {
        projectId,
        rootPath: projectPath,
        executor: new LocalToolExecutor(projectPath),
        branch,
        remote,
      };
    }

    // ticketId provided → create/return ticket worktree
    const worktreePath = this.getWorktreePath(projectPath, ticketId);
    const branchName = this.getBranchName(ticketId);

    // Check if worktree already exists
    const worktreeExists = await this.worktreeExists(worktreePath);

    if (!worktreeExists) {
      await this.createWorktree(projectPath, ticketId, worktreePath, branchName);
    }

    return {
      projectId,
      ticketId,
      rootPath: projectPath,
      worktreePath,
      executor: new LocalToolExecutor(worktreePath),
      branch: branchName,
      remote,
    };
  }

  /**
   * Cleanup worktree and branch for a ticket.
   */
  async cleanup(projectId: string, ticketId?: string): Promise<void> {
    if (!ticketId) {
      // No ticketId → nothing to clean up for main worktree
      return;
    }

    const projectPath = this.getProjectPath(projectId);
    const worktreePath = this.getWorktreePath(projectPath, ticketId);
    const branchName = this.getBranchName(ticketId);

    // Remove worktree if it exists
    const exists = await this.worktreeExists(worktreePath);
    if (exists) {
      await gitWorktreeRemove(projectPath, worktreePath);
    }

    // Delete branch if it exists
    const branchExists = await gitBranchExists(projectPath, branchName);
    if (branchExists) {
      await gitDeleteBranch(projectPath, branchName);
    }
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Private helpers
  // ──────────────────────────────────────────────────────────────────────────

  private getProjectPath(projectId: string): string {
    return path.join(this.basePath, projectId);
  }

  private getWorktreePath(projectPath: string, ticketId: string): string {
    return path.join(projectPath, ".worktrees", ticketId);
  }

  private getBranchName(ticketId: string): string {
    return `ticket/${ticketId}`;
  }

  private async ensureProjectExists(projectPath: string): Promise<void> {
    try {
      await fs.access(projectPath);
    } catch {
      throw new Error(
        `Project directory does not exist: ${projectPath}. Clone repository first.`
      );
    }

    // Verify it's a git repository
    const gitDir = path.join(projectPath, ".git");
    try {
      await fs.access(gitDir);
    } catch {
      throw new Error(`Not a git repository: ${projectPath}`);
    }
  }

  private async worktreeExists(worktreePath: string): Promise<boolean> {
    try {
      await fs.access(worktreePath);
      return true;
    } catch {
      return false;
    }
  }

  private async createWorktree(
    projectPath: string,
    ticketId: string,
    worktreePath: string,
    branchName: string
  ): Promise<void> {
    // 1. Fetch latest from origin
    await gitFetch(projectPath);

    // 2. Create branch from origin/main (delete if exists)
    const branchExists = await gitBranchExists(projectPath, branchName);
    if (branchExists) {
      await gitDeleteBranch(projectPath, branchName);
    }
    await gitCreateBranch(projectPath, branchName, "origin/main");

    // 3. Create worktree
    await gitWorktreeAdd(projectPath, worktreePath, branchName);

    // 4. Configure git user identity in worktree
    const agentName = `${ticketId} Agent`;
    const agentEmail = `${ticketId}@bonsai.local`;
    await gitConfigUser(worktreePath, agentName, agentEmail);
  }
}
