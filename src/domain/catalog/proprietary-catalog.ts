export type ProprietaryStreamProtocol = 'hls' | 'dash' | 'ts';

export type ProprietaryAuthSnapshot = {
  readonly apiVersion: '1';
  readonly subject: string;
  readonly expiresAt: string | null;
};

export type ProprietaryChannel = {
  readonly id: string;
  readonly name: string;
  readonly number: number | null;
  readonly logoUrl: string | null;
  readonly group: string | null;
  readonly genres: readonly string[];
  readonly streamUrl: string;
  readonly protocol: ProprietaryStreamProtocol;
};

export type ProprietaryMovie = {
  readonly id: string;
  readonly title: string;
  readonly synopsis: string | null;
  readonly posterUrl: string | null;
  readonly bannerUrl: string | null;
  readonly genres: readonly string[];
  readonly year: number | null;
  readonly durationSeconds: number | null;
  readonly streamUrl: string;
  readonly protocol: ProprietaryStreamProtocol;
};

export type ProprietarySeries = {
  readonly id: string;
  readonly title: string;
  readonly synopsis: string | null;
  readonly posterUrl: string | null;
  readonly bannerUrl: string | null;
  readonly genres: readonly string[];
  readonly year: number | null;
};

export type ProprietaryCatalogSnapshot = {
  readonly auth: ProprietaryAuthSnapshot;
  readonly channels: readonly ProprietaryChannel[];
  readonly movies: readonly ProprietaryMovie[];
  readonly series: readonly ProprietarySeries[];
};
