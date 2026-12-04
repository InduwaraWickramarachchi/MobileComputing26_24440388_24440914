export type TaskStatus = 'pending' | 'in_progress' | 'completed';
export type TaskPriority = 'low' | 'medium' | 'high';

export interface Task {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  creator_id: string | null;
  assignee_id: string | null;
  created_at: string;
  client_updated_at: string;
  updated_at: string | null; // null = never synced
  deleted: boolean;
}

export interface Comment {
  id: string;
  task_id: string;
  creator_id: string | null;
  content: string;
  created_at: string;
  client_updated_at: string;
  updated_at: string | null; // null = never synced
  deleted: boolean;
}
