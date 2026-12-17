# Centre news signals (M2-T08)

[Researcher news](../../src/agents/researcherNews.ts) turns **one complete English sentence**
from a recent source into a pending `news_draft` proposal about an existing rescue centre.
The [model prompt](researcher-news-prompt.md) asks for an exact excerpt. The worker derives
the summary and proposed lead from the same words. It cannot publish a story, create a CMS
news document or change the centre through this adapter.

## Input and eligibility

The provider wraps the value described by `researcherNewsJSONSchema()` in `{"proposal":…}`.
`prepareResearcherNews` accepts only that inner value, the current centre, approved sources,
trusted snapshots and a clock. A literal `null` abstains. An invalid proposal fails validation.
The operator supplies the existing centre and source IDs through the
[Researcher workflow](researcher-sources.md).

| Check | Rule |
| --- | --- |
| Centre | The selected centre's numeric ID must match the proposal. Its full stored name must be the subject of the sentence, with original spelling and case. |
| Source | The cited registry ID must meet the configured trust floor of 0.8. The HTTPS URL must match the corresponding trusted snapshot exactly. For `official`, the hostname must equal the centre website's hostname after removing a leading `www.`. An approved `news` source may use another host. Social and manual sources are excluded. |
| Time | The snapshot must be at most 24 hours old. The event date must be on or before the snapshot's UTC date and no more than 30 calendar days before the current UTC date. Both limits are inclusive. |
| Evidence | The worker checks SHA-256 over the **entire** extracted UTF-8 snapshot. The quote must occur once, verbatim, at sentence boundaries. Its explicit date must match `eventDate`. |
| Confidence | Use the lowest of the model estimate, registry trust and the cap for the cited source. The caps are 0.95 for the centre's own site and 0.70 for a news report. The order of other sources has no effect. |

The sentence can follow a standalone heading such as “Latest news” or “Centre updates”.
A line break after an arbitrary clause or disclaimer does not qualify as a sentence boundary.
These are conservative editorial limits. They do not measure the probability that a story is true.

## What the editor receives

The model's `targetId` identifies the centre. The queue keeps it as `evidence.centerId` and
targets a **new** `content` record. Its `targetId` stays empty until an editor applies the
proposal. The proposed values are `diff.lead.to` and `diff.eventDate.to`, both with `from: null`.
Evidence has `kind: "researcher-news"`, the original URL, source ID, type, trust level, check
time, full snapshot SHA-256, exact quote and a separate SHA-256 of that quote. The worker
omits the page body from the queue, including unrelated footer contact details.

For example, the [offline fixtures](../../tests/unit/researcher-news.unit.spec.ts) use the
fictional centre **Harbour Rescue Centre**. The sentence “On 2026-09-09, Harbour Rescue Centre
released two seals.” supplies both the lead and the event date. A date in the footer, a
different centre with a similar name, a proposed release or a second sentence with someone's
phone number cannot supply that lead.

The accepted grammar covers short statements about seals and sea lions entering care, receiving
treatment, being transferred or released, and facilities opening, reopening or closing. Each
sentence is limited to 25 words and 240 characters. Unrecognised wording, personal details
outside the centre name, contact text and free-form additions do not fit the grammar.
Use public article permalinks. Query strings, credentials, fragments and common contact patterns
in the path are rejected. Editors must still check URLs and centre records for personal data.

## Human review

1. Open [Agent review](proposal-review.md) and follow the centre and original source links.
   Check the date, identity, context, corrections, conflicting accounts and rights to reuse the
   text. Reject an unsupported signal. The extract cannot be edited in the queue.
2. **Approve** records the accepted fingerprint in the protected review history. Both approval
   and **Apply as draft** re-read the current source and the centre's latest draft under
   PostgreSQL row locks. Changes to the centre ID, name, slug, country or website invalidate
   the signal. So do changes to source type, trust, URL or relationship, a mismatched quote,
   summary, proposed value, confidence or digest, and expired evidence. Obtain a fresh signal
   if the review window lapses.
3. **Apply as draft** checks the recorded approval and creates one EN-only `content` draft
   of type `news`, linked via `crossLink.rescueCenter` and `sources`. The date belongs to the
   event. Publication time stays empty. The draft records AI assistance and checking with
   the agent's check time. Human review and source verification remain unmarked. The editor
   can then write the headline, check attribution, edit the article and arrange translation.
   Publication is a separate human decision.

An editor or administrator can also choose **Reject** in the **Approved** queue before
a draft is created. If the source changes or the 24-hour snapshot window expires, record
the reason in **Review notes**, reject the proposal and obtain a fresh signal. Rejection
keeps the original approval and appends the reviewer, time, notes and proposed changes
to the review history. It creates no draft. If another reviewer has already applied the
proposal, the rejection cannot change that decision or the draft.

The [review service](../../src/agents/newsReview.ts) recomputes the quote digest and a
fingerprint binding the centre, citation, date, excerpt and confidence. It does not refetch the
page. Only the worker compares the full snapshot with its hash. An unsigned digest cannot
prove that an arbitrary API client actually fetched the page or submitted genuine evidence.
An editor must read the linked original. The separate
[centre proposal contract](researcher-contract.md) handles changes to the directory.
