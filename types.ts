export enum PostStatus {
  DRAFT = 'DRAFT',
  PENDING_APPROVAL = 'PENDING_APPROVAL',
  APPROVED = 'APPROVED',
  SCHEDULED = 'SCHEDULED',
  PUBLISHED = 'PUBLISHED',
  ERROR = 'ERROR'
}

export enum MediaType {
  IMAGE = 'IMAGE',
  VIDEO = 'VIDEO',
  REEL = 'REEL',
  TEXT = 'TEXT'
}

export enum CopyrightStatus {
  CHECKING = 'CHECKING',
  CLEAN = 'CLEAN',
  WARNING = 'WARNING',
  BLOCKED = 'BLOCKED',
  NOT_APPLICABLE = 'NOT_APPLICABLE'
}

export interface CopyrightMatch {
  timestamp: string;
  rightsHolder: string;
  type: 'AUDIO' | 'VISUAL';
  description: string;
}

export interface CopyrightAnalysis {
  status: CopyrightStatus;
  summary: string;
  matches: CopyrightMatch[];
  suggestedActions: string[];
}

export interface AIScore {
  qualityScore: number; // 1-10
  engagementProbability: number; // 1-10
  emotionalImpact: string;
  policyRisk: boolean;
  spamScore: number;
}

export interface AIAnalysis {
  generatedCaption?: string;
  suggestedHashtags?: string[];
  bestPostingTimes?: string[]; // ISO strings
  score?: AIScore;
  repetitiveWarning?: boolean;
}

export interface MediaItem {
  id: string;
  file: File | null;
  previewUrl: string;
  type: MediaType;
  fbMediaId?: string; // ID returned from unpublished upload
  copyrightAnalysis?: CopyrightAnalysis;
}

export interface ScheduleConfig {
  scheduledAt: string; // ISO String
  timezone: string; // IANA
  isRecurring: boolean;
  recurrenceRule?: string; // Simple representation for demo: 'DAILY', 'WEEKLY'
}

export interface Post {
  id: string;
  caption: string;
  hashtags: string[];
  media: MediaItem[];
  status: PostStatus;
  schedule: ScheduleConfig;
  aiAnalysis: AIAnalysis;
  authorId: string;
}

export interface User {
  id: string;
  name: string;
  role: 'ADMIN' | 'EDITOR' | 'VIEWER';
  avatar: string;
  email: string;
}

export interface FBPage {
  id: string;
  name: string;
  access_token: string; // Long-lived token
  category: string;
  tasks: string[];
  picture?: {
    data: {
      url: string;
    }
  }
}

export interface AuthState {
  isAuthenticated: boolean;
  user: User | null;
  connectedPage: FBPage | null;
  isLoading: boolean;
}

export type ScheduleMode = 'MANUAL' | 'INTERVAL' | 'SPREAD';

export interface IntervalConfig {
  mode: ScheduleMode;
  startTime: string;
  intervalMinutes: number;
  endTime?: string; // For SPREAD mode
  respectBlackout: boolean;
  maxPerDay: number;
}

export interface UploadItemData {
  file: File; 
  copyright: CopyrightAnalysis; 
  scheduledAt?: string;
  caption?: string;
  hashtags?: string[];
}