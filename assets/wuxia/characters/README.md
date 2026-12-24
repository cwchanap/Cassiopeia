# Character design sheets

Anime design sheets for the 16 characters. They are the input for the Tripo Studio models.

- `<character>/front.png`, `left.png`, `back.png`, `right.png`: one view each.
- `<character>/sheet.png`: the four views together, for review.
- `<character>/prompt.txt`: the prompt and the reference images used.
- `contact-full.png`, `contact-140px.png`: all front views side by side.

The reference images named in the prompts sit under `tmp/anime-wuxia-concepts/` and are not
committed. They include the approved cast concept and portrait crops taken from
`static/images/wuxia/ink-portraits.png` and `ink-portraits-battle.png`.

## Before making the 3D models

Only the Initiate has been modelled so far; the steps are under "Character models" in
`../README.md`. Where views disagree, follow `front.png`.

- Most characters are 7 to 8 heads tall, like the approved cast concept. Brother Shi is about 7.4.
- Ribbon tails fly to one side in front but hang down the middle at the back (Shi, Senior Brother
  Lu, Sparring Disciple and others). Try one of these characters early.
- Hairpins run side to side in the front and back views but front to back in the side views
  (Elder Shen, Auntie Qin).
- Senior Brother Lu: `right.png` is `left.png` mirrored, so the bamboo leaf on his right chest is
  missing.
- Brother Shi: the side views place his eyes higher, and imply a gold strip on both sides of the
  tunic where the front view has one.
- Initiate: his hands are turned differently from the other characters'.
- Bandit Chief and Bandit Archer: patches do not match between views.
- Old Zhu's eyes are narrowed almost shut, which a model would likely keep.
- Each view is small (roughly 500 to 600 by 900 px), so upscaling first may help faces.
