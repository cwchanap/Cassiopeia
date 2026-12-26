/** Both languages sit side by side, so a row that misses one is a type error. */
export type Translation = {
	/** Traditional Chinese. */
	readonly zh: string;
	readonly ja: string;
};

export type Catalog = Readonly<Record<string, Translation>>;
