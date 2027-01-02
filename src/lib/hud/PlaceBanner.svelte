<script lang="ts">
	import { t } from '$lib/i18n/locale.svelte';
	import type { Attachment } from 'svelte/attachments';
	import { fade } from 'svelte/transition';

	let {
		region,
		visible = true,
		duration = 5000
	}: {
		region: string | null;
		visible?: boolean;
		duration?: number;
	} = $props();

	let expired = $state(false);

	const announce: Attachment<HTMLElement> = () => {
		expired = false;
		const timer = setTimeout(() => {
			expired = true;
		}, duration);
		return () => clearTimeout(timer);
	};
</script>

{#key region}
	<div style:display="contents" {@attach announce}>
		{#if region !== null && !expired}
			<div
				class="place-banner"
				class:obscured={!visible}
				data-testid="place-banner"
				transition:fade={{ duration: 400 }}
			>
				{t(region)}
			</div>
		{/if}
	</div>
{/key}

<style>
	.place-banner {
		position: absolute;
		top: 22%;
		left: 50%;
		width: min(410px, calc(100% - 40px));
		padding: 16px 48px 14px;
		transform: translateX(-50%);
		color: var(--paper);
		font: 600 38px/1.1 var(--font-latin);
		letter-spacing: 0.06em;
		text-align: center;
		text-wrap: balance;
		text-shadow: 0 2px 8px rgb(0 0 0 / 65%);
		isolation: isolate;
	}
	.place-banner::before {
		position: absolute;
		z-index: -1;
		inset: 0;
		background: linear-gradient(100deg, rgb(27 24 21 / 90%), rgb(27 24 21 / 86%));
		clip-path: polygon(
			0 22%,
			6% 4%,
			22% 0,
			49% 4%,
			77% 0,
			95% 8%,
			100% 27%,
			97% 60%,
			100% 88%,
			87% 100%,
			52% 96%,
			15% 100%,
			3% 91%
		);
		content: '';
	}
	.place-banner.obscured {
		visibility: hidden;
	}
	@media (max-width: 720px) {
		.place-banner {
			padding: 14px 42px;
			font-size: 28px;
		}
	}
</style>
