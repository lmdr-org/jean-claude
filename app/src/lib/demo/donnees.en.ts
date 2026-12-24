import type { ProjetInvente, SessionInventee } from './donnees.ts';

/** The made-up projects of the demo, in English: the same as `donnees.ts`, card for card. */

export const PROJETS_EN: ProjetInvente[] = [
	{
		id: 'vegetable-patch',
		nom: 'Vegetable patch',
		groupe: 'applications',
		touche: 1,
		suivi: `---
project: vegetable-patch
status: in-progress
summary: The sowing and watering notebook, on the phone
---

# Vegetable patch

## In progress
- [ ] Sort the sowings by sprouting date @agent ~feat/sort-sowings ^k3f9
- [~] Watering reminders on Android 15: written, never seen ringing on a real phone @agent ({-1}, \`b81c04e\`) ^r7md

## For Alice
- [ ] Publish 1.2 on the store: the signing key is only on your computer @alice !blocking → runbooks/publish.md#publish-a-version ^p2a1
- [ ] Choose the icon among the three drafts @alice → https://example.org/vegetable-patch/icons ^c4e8

## Next
- [ ] Export the year's notebook as a PDF ^w7b3
- [ ] Share a plot between several people → docs/sharing.md#what-is-left-to-decide ^h2n6

## Done
- [x] The map of the plots, drawn with a finger @agent ({-4}, \`7d20fe1\`, seen working on the tablet) ^m8c0
- [x] Open the store account @alice ({-9}) ^b1q5
- [x] The catalogue of 140 vegetables and their sowing dates @agent ({-12}, \`e90a7c3\`) ^t6x2

## Log
- {-1}: Watering reminders written, tests green; still to be heard on a phone
- {-4}: Map of the plots merged and tried on the tablet
`,
		documents: {
			'README.md': `# Vegetable patch

> As of **{-4}**: the map of the plots is in \`main\`.

A sowing and watering notebook. Offline first, syncing later.
`,
			'runbooks/publish.md': `# Publish Vegetable patch

## Publish a version

The signing key never leaves Alice's computer: no session can do this for her.

\`\`\`sh
# 1. Go to the version to publish
git switch main && git pull --ff-only
git describe --tags

# 2. Build and sign (you are asked for the passphrase)
pnpm android:sign --version 1.2.0

# 3. Send to the store, to 10% of the phones first
pnpm store:send --track production --share 10
\`\`\`

It is done when the store page says "1.2.0 · rolling out". The next day, if nobody complains:
\`pnpm store:send --track production --share 100\`.

## Go back

\`\`\`sh
# 1. Stop the rollout; the phones already updated stay updated
pnpm store:stop --track production
\`\`\`
`,
			'docs/sharing.md': `# Share a plot

## What is left to decide

- An invitation link, or a code to type?
- Who can delete a sowing: everyone, or only the person who noted it?

The simplest to write is the six-digit code, valid for one hour.
`
		},
		branches: [
			{
				nom: 'feat/sort-sowings',
				jours: 0,
				sujet: 'feat: sort by sprouting date',
				worktree: true
			}
		],
		souvenirs: [
			{
				nom: 'no-account-required',
				description:
					'Vegetable patch must work without an account or a network; syncing is a bonus',
				type: 'project'
			}
		]
	},
	{
		id: 'cooking-pot',
		nom: 'Cooking pot',
		groupe: 'applications',
		touche: 5,
		suivi: `---
project: cooking-pot
status: live
summary: The family recipes, written together
---

# Cooking pot

## In progress
- [ ] Import a recipe from a photo @agent ~feat/photo → docs/photo.md#where-the-import-stands ^f5k2

## For Alice
- [ ] Read over the "your data" page before it goes live @alice ^d3r7

## Next
- [ ] A timer for each step, that rings with the screen off ^n9v4
- [ ] Quantities for a different number of people ^y1s8

## Done
- [x] Search ignores accents @agent ({-2}, \`31bb9f0\`, live and tried) ^z8c5
- [x] Move the database to the new version @alice ({-15}, backup checked first) ^a6j3

## Log
- {0}: The import reads the title and the ingredients; handwritten steps are still to do
- {-2}: Accent-free search is live
`,
		documents: {
			'README.md': '# Cooking pot\n\n> As of **{-2}**: search ignores accents.\n',
			'docs/photo.md': `# Importing a photo

## Where the import stands

- [x] The title and the ingredients of a printed page
- [ ] Steps written by hand
- [ ] Ask when a word cannot be read, instead of guessing

Twenty test recipes are in \`tests/photos/\`.
`
		},
		branches: [
			{ nom: 'feat/photo', jours: 0, sujet: 'feat(photo): read the ingredients', worktree: true }
		]
	},
	{
		id: 'bike-log',
		nom: 'Bike log',
		groupe: 'applications',
		touche: 52,
		avance: 3,
		suivi: `---
project: bike-log
status: in-progress
summary: The rides, and the wear of every part
---

# Bike log

## In progress
- [ ] Recognise the same ride imported from two watches @agent ^g4w1

## For Alice
- [ ] Push the three commits left on the computer @alice → runbooks/push.md#push-and-check ^u2p9

## Next
- [ ] Warn before the chain is worn out ^e7t3

## Done
- [x] Importing GPX tracks @agent ({-6}, \`c55e1a8\`) ^q3b6

## Log
- {-2}: GPX import reworked: breaks no longer count in the average
`,
		documents: {
			'runbooks/push.md': `# Push

## Push and check

\`\`\`sh
# 1. See what goes out
git log --oneline origin/main..main

# 2. Push
git push origin main
\`\`\`

It is done when the project's details no longer say "3 to push".
`
		}
	},
	{
		id: 'home-server',
		nom: 'Home server',
		groupe: 'infra',
		touche: 9,
		suivi: `---
project: home-server
status: live
summary: The little machine under the stairs, and what it runs
---

# Home server

## In progress
- [ ] Gather the logs in one place @agent ~logs ^s1d7

## For Alice
- [ ] Renew the certificate before {+6}: it takes the registrar's token @alice !blocking → runbooks/certificate.md#renew-by-hand ^x5g2
- [ ] Buy a disk: the oldest one reports reallocated sectors @alice ^j8h4

## Next
- [ ] Update the kernel, then restart on a Sunday morning ^i6y9

## Done
- [x] The alert when a disk goes over 85% @agent ({-3}, \`0fa77d2\`, received on the phone) ^l2m5

## Log
- {-3}: Disk alert tried for real with a 40 GB file
`,
		documents: {
			'runbooks/certificate.md': `# The certificate

## Renew by hand

The automatic renewal has been failing since the registrar changed its address. The token is in your
password manager, under "registrar"; it must not enter a session.

\`\`\`sh
# 1. See the end date
ssh home 'openssl x509 -enddate -noout -in /etc/certificates/home.pem'

# 2. Renew; you are asked for the token, it does not show
ssh -t home 'sudo renew-certificate home.example.org'

# 3. Reload, then check from the outside
ssh home 'sudo systemctl reload proxy'
curl -sI https://home.example.org | head -1
\`\`\`

It is done when step 1 gives a date three months from now.
`
		},
		branches: [{ nom: 'logs', jours: 1, sujet: 'feat: one log for all the services' }],
		souvenirs: [
			{
				nom: 'no-restart-on-weekdays',
				description: 'The whole house depends on this machine: restart on Sunday mornings',
				type: 'feedback'
			}
		]
	},
	{
		id: 'backups',
		nom: 'Backups',
		groupe: 'infra',
		touche: 30,
		suivi: `---
project: backups
status: in-progress
summary: Three copies, two kinds of storage, one away from home
---

# Backups

## In progress
- [~] The copy away from home: it goes out every night, nobody has restored anything yet @agent ({-1}, \`9be3310\`) ^v4z8

## For Alice
- [ ] Restore a folder picked at random, and read it over @alice → runbooks/restore.md#a-folder-at-random ^o3k6

## Next
- [ ] A restore test every month, without anyone ^b9u1

## Done
- [x] Encrypt before sending @agent ({-8}, \`44d1c0b\`) ^w5e4

## Log
- {-1}: First copy away from home: 212 GB in 9 h
`,
		documents: {
			'runbooks/restore.md': `# Restore

## A folder at random

A backup nobody has ever read is not a backup.

\`\`\`sh
# 1. Pick a folder of the last copy
backup list latest | shuf -n 1

# 2. Restore it on the side, never over the original
backup restore latest --folder "$PICKED" --to /tmp/checked

# 3. Compare
diff -r "$PICKED" /tmp/checked && echo identical
\`\`\`
`
		}
	},
	{
		id: 'harbour-bookshop',
		nom: 'Harbour bookshop',
		groupe: 'websites',
		touche: 3,
		suivi: `---
project: harbour-bookshop
status: in-progress
summary: A bookshop's website: its events and its favourites
---

# Harbour bookshop

## In progress
- [ ] The calendar of events, for the bookseller to fill in herself @agent ~feat/events ^r2c7
- [ ] Images three times lighter @agent ^t9f5

## For Alice
- [ ] Show the home page to the bookseller and note what she changes @alice !blocking ^k6l3

## Next
- [ ] A newsletter, without a tracker ^m1w8

## Done
- [x] The home page mock-up @agent ({-5}, \`d4e8821\`) ^n7a2
- [x] The domain name, in the bookseller's own name @alice ({-20}) ^c8i9

## Log
- {0}: Images on the home page go from 4.1 MB to 1.3 MB
`,
		documents: {
			'README.md': '# Harbour bookshop\n\nA static website, one page per event.\n'
		},
		branches: [{ nom: 'feat/events', jours: 0, sujet: 'feat: add an event', worktree: true }],
		modifies: 4
	},
	{
		id: 'neighbourhood-diary',
		nom: 'Neighbourhood diary',
		groupe: 'websites',
		touche: 75,
		suivi: `---
project: neighbourhood-diary
status: live
summary: What is on within a ten-minute walk
---

# Neighbourhood diary

## For Alice
- [ ] Answer the community centre, which would like to publish by itself @alice ^h5q1

## Next
- [ ] A calendar feed to add to a phone ^f3s6

## Done
- [x] Remove past events every night @agent ({-10}, \`a02b9d7\`) ^y4n8

## Log
- {-10}: Nightly clean-up is live, seen running twice
`
	},
	{
		id: 'photo-sorting',
		nom: 'Photo sorting',
		groupe: 'tools',
		touche: 26,
		suivi: `---
project: photo-sorting
status: in-progress
summary: Find the duplicates in twenty years of photos, without deleting anything
---

# Photo sorting

## In progress
- [ ] Compare two photos that are almost the same @agent ^d7x4

## Next
- [ ] Suggest one album per trip ^p9o2
- [ ] A page to choose with the keyboard ^a3g8

## Done
- [x] Read the dates even when the camera lost them @agent ({-7}, \`6c1f5e2\`) ^j5v1

## Log
- {-1}: 38,000 photos read in 11 minutes
`,
		avance: 1
	},
	{
		id: 'balcony-weather',
		nom: 'Balcony weather',
		groupe: 'tools',
		touche: 900,
		suivi: `---
project: balcony-weather
status: paused
summary: Three sensors and a small screen
---

# Balcony weather

## Next
- [ ] Start again once the humidity sensor is replaced ^e2k7

## Done
- [x] The screen turns off at night @agent ({-38}, \`8a7d3b6\`) ^u6r4
`
	},
	{
		id: 'crosswords',
		nom: 'Crosswords',
		groupe: 'tools',
		touche: 40,
		suivi: `---
project: crosswords
status: idea
summary: A new grid every Sunday, to print
---

# Crosswords

## Next
- [ ] Find a free dictionary with short definitions ^i1t5
- [ ] Try a 10 by 10 grid ^s8b3
`
	},
	{
		id: 'server-recipes',
		nom: 'Server recipes',
		groupe: 'infra',
		touche: 20,
		documents: {
			'README.md': `# Server recipes

- [ ] Write what it takes to start again from an empty machine
- [ ] Tidy up the old scripts
`
		},
		branches: [{ nom: 'from-scratch', jours: 2, sujet: 'docs: start from an empty machine' }]
	},
	{
		id: 'old-blog',
		nom: 'Old blog',
		groupe: 'websites',
		touche: 9000,
		archive: true
	}
];

export const SESSIONS_EN: SessionInventee[] = [
	{
		projet: 'harbour-bookshop',
		nom: 'The calendar of events',
		statut: 'idle',
		etat: 'done',
		depuis: 14,
		message: 'Can an event last several days, like a festival? I stop here until I know.'
	},
	{
		projet: 'home-server',
		nom: 'Gather the logs',
		statut: 'idle',
		etat: 'blocked',
		depuis: 3,
		message: 'I would like to restart the log service.',
		agent: 'opencode',
		commande: 'systemctl --user restart logs'
	},
	{
		projet: 'vegetable-patch',
		nom: 'Sort the sowings by sprouting date',
		statut: 'busy',
		etat: 'working',
		depuis: 2,
		message: 'Sorting works, I am writing the tests for sowings without a date.'
	}
];
