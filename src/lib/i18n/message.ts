/**
 * Player text as plain data. The English source text is the message and its lookup key, so game
 * content stays readable and the simulation never needs to know which language is on screen.
 * A sentence built from parts keeps its `{name}` placeholders; a value may be a message itself.
 */
export type Message =
	| string
	| {
			readonly text: string;
			readonly values: Readonly<Record<string, Message | number>>;
	  };

export function msg(text: string, values: Readonly<Record<string, Message | number>>): Message {
	return { text, values };
}
