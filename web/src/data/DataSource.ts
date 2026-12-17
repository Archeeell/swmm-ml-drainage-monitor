import type {
  ApiErrorCode,
  ApiMeta,
  CreatePointInput,
  CreatePointResponse,
  HistoryRange,
  MonitoringPoint,
  Reading,
  SystemMeta,
  WhatIfPredictResponse,
} from "@/data/schemas";

export type DataSourceErrorCode =
  | ApiErrorCode
  | "network_error"
  | "parse_error"
  | "config_error";

export class DataSourceError extends Error {
  readonly code: DataSourceErrorCode;
  readonly fields?: Record<string, string>;
  readonly status?: number;

  constructor(
    code: DataSourceErrorCode,
    message: string,
    fields?: Record<string, string>,
    status?: number,
  ) {
    super(message);
    this.name = "DataSourceError";
    this.code = code;
    if (fields !== undefined) {
      this.fields = fields;
    }
    if (status !== undefined) {
      this.status = status;
    }
  }
}

export interface ApiRequestOptions {
  signal?: AbortSignal;
}

export interface DataSource {
  readonly kind: "mock" | "firebase";

  subscribePoints(
    onData: (points: MonitoringPoint[]) => void,
    onError?: (error: Error) => void,
  ): () => void;

  subscribeSystemMeta(
    onData: (meta: SystemMeta | null) => void,
    onError?: (error: Error) => void,
  ): () => void;

  getReadings(pointId: string, range: HistoryRange): Promise<Reading[]>;

  getApiMeta(options?: ApiRequestOptions): Promise<ApiMeta>;

  predictWhatIf(
    rainfallIntensity: number,
    pointIds?: string[],
    options?: ApiRequestOptions,
  ): Promise<WhatIfPredictResponse>;

  createPoint(
    input: CreatePointInput,
    passcode: string,
    options?: ApiRequestOptions,
  ): Promise<CreatePointResponse>;
}
