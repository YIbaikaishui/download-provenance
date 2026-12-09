export interface ProvenanceRecord {
  id: string;
  downloadId: number;
  filename: string;
  downloadUrl: string;
  pageUrl: string;
  pageTitle: string;
  contextSnippet: string;
  domain: string;
  mime: string;
  fileSize: number;
  createdAt: number;
  note: string;
  tags: string[];
}
