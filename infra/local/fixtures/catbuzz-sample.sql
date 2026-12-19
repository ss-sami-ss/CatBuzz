--
-- PostgreSQL database dump
--

\restrict T84exv4rRKtjeLT8DPZW6ncYVkTR6KG2QhhnHG7mIQJdA9g23nb429SYaGjxrw6

-- Dumped from database version 18.7
-- Dumped by pg_dump version 18.7

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Data for Name: users; Type: TABLE DATA; Schema: public; Owner: -
--

SET SESSION AUTHORIZATION DEFAULT;

ALTER TABLE public.users DISABLE TRIGGER ALL;

COPY public.users (id, username, normalized_username, status, version, created_at, updated_at) FROM stdin;
13d2af85-5b0d-4495-ba59-f2b7f5bc725d	sample_admin	sample_admin	active	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00
032c9c4c-b93d-4377-aa21-332bee1059e4	sample_vet	sample_vet	active	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00
151f8c1b-464d-4883-be24-182cdc9f595d	sample_vet_pending	sample_vet_pending	active	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00
3311e236-aa9e-4e39-bd14-c932b829e6d5	sample_volunteer_1	sample_volunteer_1	active	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00
f4500021-1828-4ef7-9896-8f96588b7290	sample_volunteer_2	sample_volunteer_2	active	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00
62b07652-470d-4d23-8be3-9822bb93f872	sample_volunteer_3	sample_volunteer_3	active	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00
0bf72075-3cb0-406f-9103-986d32d790a8	sample_caregiver	sample_caregiver	active	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00
5f9c49ea-507c-4be8-9d3a-3923fc20b4d6	sample_owner	sample_owner	active	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00
9cdfdda8-993f-4ced-8b62-1d5943b91629	sample_new_user	sample_new_user	pending_activation	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00
7801936f-b6d2-4a9b-9d5e-3e61bcafb4aa	sample_suspended	sample_suspended	suspended	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00
\.


ALTER TABLE public.users ENABLE TRIGGER ALL;

--
-- Data for Name: cats; Type: TABLE DATA; Schema: public; Owner: -
--

ALTER TABLE public.cats DISABLE TRIGGER ALL;

COPY public.cats (id, current_name, sex, age_estimate, markings, lifecycle, custody, owner_user_id, canonical_cat_id, needs, public_cell_id, public_area_label, last_seen_at, created_by, version, created_at, updated_at, archived_at) FROM stdin;
1b4b6845-4abb-43b7-9545-433ea788bc21	نارنج نمونه 1	female	kitten	\N	active	street	\N	\N	{}	g0.01:5140:3569	محلهٔ نمونهٔ الف	2026-12-18 23:00:00+00	f4500021-1828-4ef7-9896-8f96588b7290	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
1b1bf7d9-b719-4edb-b925-966d57e0c552	برفی نمونه 2	male	young	\N	active	street	\N	\N	{food_water}	g0.01:5138:3567	محلهٔ نمونهٔ ب	2026-12-18 20:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
d196f2ea-82a7-4644-a66f-658762c7930f	خال‌خالی نمونه 3	unknown	adult	\N	active	street	\N	\N	{medical}	g0.01:5138:3570	محلهٔ نمونهٔ ج	2026-12-18 17:00:00+00	f4500021-1828-4ef7-9896-8f96588b7290	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
29c4d9a2-816e-482e-95a7-824d4d230297	دودی نمونه 4	female	senior	\N	active	street	\N	\N	{urgent,medical}	g0.01:5140:3569	محلهٔ نمونهٔ د	2026-12-18 14:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
fc79888e-14f5-483d-a1a7-c4f7e922337b	عسلی نمونه 5	male	unknown	\N	active	street	\N	\N	{adoption}	g0.01:5139:3570	محلهٔ نمونهٔ ه	2026-12-18 11:00:00+00	f4500021-1828-4ef7-9896-8f96588b7290	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
55321fe8-a6ff-4282-b45d-4f35533e6d83	ببری نمونه 6	unknown	kitten	\N	active	street	\N	\N	{food_water,adoption}	g0.01:5137:3570	محلهٔ نمونهٔ الف	2026-12-18 08:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
7a09e78a-2f72-4665-ae51-d2ef3f48e7fd	\N	female	young	\N	active	street	\N	\N	{}	g0.01:5139:3567	محلهٔ نمونهٔ ب	2026-12-18 05:00:00+00	f4500021-1828-4ef7-9896-8f96588b7290	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
2557d8b4-f9fa-4495-bc46-dc5b2def9180	زیتون نمونه 8	male	adult	\N	active	street	\N	\N	{food_water}	g0.01:5140:3570	محلهٔ نمونهٔ ج	2026-12-18 02:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
8732e453-bd93-4188-91f8-f26799e019db	فلفل نمونه 9	unknown	senior	\N	active	street	\N	\N	{medical}	g0.01:5139:3569	محلهٔ نمونهٔ د	2026-12-17 23:00:00+00	f4500021-1828-4ef7-9896-8f96588b7290	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
7bef662b-a2b2-4e1f-acc3-28b70bfa923e	نخودی نمونه 10	female	unknown	\N	active	street	\N	\N	{urgent,medical}	g0.01:5139:3567	محلهٔ نمونهٔ ه	2026-12-17 20:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
7bc26982-3614-45f0-b150-9fe8ad1304fa	پشمک نمونه 11	male	kitten	\N	active	street	\N	\N	{adoption}	g0.01:5138:3567	محلهٔ نمونهٔ الف	2026-12-17 17:00:00+00	f4500021-1828-4ef7-9896-8f96588b7290	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
1df0489a-e906-41b6-8ede-462a1456c67a	مخملی نمونه 12	unknown	young	\N	active	street	\N	\N	{food_water,adoption}	g0.01:5137:3567	محلهٔ نمونهٔ ب	2026-12-17 14:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
9d24c2c9-ff20-48fd-a424-99b9162c21c6	گردو نمونه 13	female	adult	\N	active	street	\N	\N	{}	g0.01:5138:3567	محلهٔ نمونهٔ ج	2026-12-17 11:00:00+00	f4500021-1828-4ef7-9896-8f96588b7290	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
f87060e4-965a-48f7-8029-17422baf206c	\N	male	senior	\N	active	street	\N	\N	{food_water}	g0.01:5139:3567	محلهٔ نمونهٔ د	2026-12-17 08:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
7acc1265-8942-477a-974e-75137b78cdd1	ابری نمونه 15	unknown	unknown	\N	active	street	\N	\N	{medical}	g0.01:5139:3570	محلهٔ نمونهٔ ه	2026-12-17 05:00:00+00	f4500021-1828-4ef7-9896-8f96588b7290	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
cf9881a3-41e5-4271-a910-866a61d8c298	نارنج نمونه 16	female	kitten	\N	active	street	\N	\N	{urgent,medical}	g0.01:5136:3568	محلهٔ نمونهٔ الف	2026-12-17 02:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
cabef1d2-a54c-4746-913b-5893ad0a129f	برفی نمونه 17	male	young	\N	active	street	\N	\N	{adoption}	g0.01:5137:3570	محلهٔ نمونهٔ ب	2026-12-16 23:00:00+00	f4500021-1828-4ef7-9896-8f96588b7290	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
a8165b15-2277-4332-9119-e5fc4fe2153d	خال‌خالی نمونه 18	unknown	adult	\N	active	street	\N	\N	{food_water,adoption}	g0.01:5138:3568	محلهٔ نمونهٔ ج	2026-12-16 20:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
fc8816a5-8604-4019-aad9-c2821c6a36d5	دودی نمونه 19	female	senior	\N	active	street	\N	\N	{}	g0.01:5140:3568	محلهٔ نمونهٔ د	2026-12-16 17:00:00+00	f4500021-1828-4ef7-9896-8f96588b7290	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
f09d0155-60e7-461b-a9f8-aaa3ac3d7623	عسلی نمونه 20	male	unknown	\N	active	street	\N	\N	{food_water}	g0.01:5138:3569	محلهٔ نمونهٔ ه	2026-12-16 14:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
cfb00453-3678-4567-8b1e-b5fa7bfe2df4	\N	unknown	kitten	\N	active	street	\N	\N	{medical}	g0.01:5140:3569	محلهٔ نمونهٔ الف	2026-12-16 11:00:00+00	f4500021-1828-4ef7-9896-8f96588b7290	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
c2ae6d00-e046-4a90-a341-49916bb6ef7e	شکلات نمونه 22	female	young	\N	active	street	\N	\N	{urgent,medical}	g0.01:5137:3567	محلهٔ نمونهٔ ب	2026-12-16 08:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
577040a1-ac20-4484-b3d2-67950b3de2b2	زیتون نمونه 23	male	adult	\N	active	street	\N	\N	{adoption}	g0.01:5137:3568	محلهٔ نمونهٔ ج	2026-12-16 05:00:00+00	f4500021-1828-4ef7-9896-8f96588b7290	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
c23b5ded-b18f-4270-b21a-61a3b5791781	فلفل نمونه 24	unknown	senior	\N	active	street	\N	\N	{food_water,adoption}	g0.01:5139:3570	محلهٔ نمونهٔ د	2026-12-16 02:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
877366da-f40a-4ca5-a5a0-8236f7c9a229	نخودی نمونه 25	female	unknown	\N	active	street	\N	\N	{}	g0.01:5136:3570	محلهٔ نمونهٔ ه	2026-12-15 23:00:00+00	f4500021-1828-4ef7-9896-8f96588b7290	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
dd6983fe-7651-485f-89cf-f2d2619f5e6f	پشمک نمونه 26	male	kitten	\N	active	street	\N	\N	{food_water}	g0.01:5137:3567	محلهٔ نمونهٔ الف	2026-12-15 20:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
a2a02017-6877-4dda-8265-51ca2c2bd2d3	مخملی نمونه 27	unknown	young	\N	active	street	\N	\N	{medical}	g0.01:5138:3569	محلهٔ نمونهٔ ب	2026-12-15 17:00:00+00	f4500021-1828-4ef7-9896-8f96588b7290	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
fb051823-ce2e-4893-87ba-72c3b1efde84	\N	female	adult	\N	active	street	\N	\N	{urgent,medical}	g0.01:5138:3567	محلهٔ نمونهٔ ج	2026-12-15 14:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
86aff8dd-4008-42e2-89bb-bb231424428c	لیمو نمونه 29	male	senior	\N	active	street	\N	\N	{adoption}	g0.01:5138:3569	محلهٔ نمونهٔ د	2026-12-15 11:00:00+00	f4500021-1828-4ef7-9896-8f96588b7290	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
f10430a5-6ca1-484e-96c0-3c80ada986ac	ابری نمونه 30	unknown	unknown	\N	active	street	\N	\N	{food_water,adoption}	g0.01:5140:3570	محلهٔ نمونهٔ ه	2026-12-15 08:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
fcca053c-4c83-45e7-b5e8-33263d70b0f7	گربهٔ خانگی نمونه	unknown	unknown	\N	active	owned	5f9c49ea-507c-4be8-9d3a-3923fc20b4d6	\N	{}	\N	\N	\N	5f9c49ea-507c-4be8-9d3a-3923fc20b4d6	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00	\N
00000000-0000-4000-8000-000000000101	پشمک	unknown	unknown	\N	active	street	\N	\N	{adoption}	g0.01:5136:3575	محلهٔ نمونهٔ سیمای ایران	2026-11-15 12:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:54.655359+00	2026-12-19 12:01:54.655359+00	\N
00000000-0000-4000-8000-000000000102	موکا	unknown	unknown	\N	active	street	\N	\N	{food_water}	g0.01:5136:3575	محلهٔ نمونهٔ سیمای ایران	2026-11-15 12:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:54.655359+00	2026-12-19 12:01:54.655359+00	\N
00000000-0000-4000-8000-000000000103	توت	unknown	unknown	\N	active	street	\N	\N	{adoption}	g0.01:5136:3575	محلهٔ نمونهٔ سیمای ایران	2026-11-15 12:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:54.655359+00	2026-12-19 12:01:54.655359+00	\N
00000000-0000-4000-8000-000000000104	پنبه	unknown	unknown	\N	active	street	\N	\N	{food_water}	g0.01:5136:3575	محلهٔ نمونهٔ سیمای ایران	2026-11-15 12:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:54.655359+00	2026-12-19 12:01:54.655359+00	\N
00000000-0000-4000-8000-000000000105	شیر	unknown	unknown	\N	active	street	\N	\N	{adoption}	g0.01:5136:3575	محلهٔ نمونهٔ سیمای ایران	2026-11-15 12:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:54.655359+00	2026-12-19 12:01:54.655359+00	\N
00000000-0000-4000-8000-000000000106	نخود	unknown	unknown	\N	active	street	\N	\N	{food_water}	g0.01:5136:3575	محلهٔ نمونهٔ سیمای ایران	2026-11-15 12:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:54.655359+00	2026-12-19 12:01:54.655359+00	\N
00000000-0000-4000-8000-000000000107	ماه	unknown	unknown	\N	active	street	\N	\N	{adoption}	g0.01:5136:3575	محلهٔ نمونهٔ سیمای ایران	2026-11-15 12:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:54.655359+00	2026-12-19 12:01:54.655359+00	\N
00000000-0000-4000-8000-000000000108	نقره	unknown	unknown	\N	active	street	\N	\N	{food_water}	g0.01:5136:3575	محلهٔ نمونهٔ سیمای ایران	2026-11-15 12:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:54.655359+00	2026-12-19 12:01:54.655359+00	\N
00000000-0000-4000-8000-000000000109	تافی	unknown	unknown	\N	active	street	\N	\N	{adoption}	g0.01:5136:3575	محلهٔ نمونهٔ سیمای ایران	2026-11-15 12:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:54.655359+00	2026-12-19 12:01:54.655359+00	\N
00000000-0000-4000-8000-000000000110	چیپس	unknown	unknown	\N	active	street	\N	\N	{food_water}	g0.01:5136:3575	محلهٔ نمونهٔ سیمای ایران	2026-11-15 12:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:54.655359+00	2026-12-19 12:01:54.655359+00	\N
00000000-0000-4000-8000-000000000111	خرما	unknown	unknown	\N	active	street	\N	\N	{adoption}	g0.01:5135:3575	محلهٔ نمونهٔ سیمای ایران	2026-11-15 12:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:54.655359+00	2026-12-19 12:01:54.655359+00	\N
00000000-0000-4000-8000-000000000112	میشا	unknown	unknown	\N	active	street	\N	\N	{food_water}	g0.01:5136:3575	محلهٔ نمونهٔ سیمای ایران	2026-11-15 12:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:54.655359+00	2026-12-19 12:01:54.655359+00	\N
00000000-0000-4000-8000-000000000113	کشمش	unknown	unknown	\N	active	street	\N	\N	{adoption}	g0.01:5136:3575	محلهٔ نمونهٔ سیمای ایران	2026-11-15 12:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:54.655359+00	2026-12-19 12:01:54.655359+00	\N
00000000-0000-4000-8000-000000000114	پونه	unknown	unknown	\N	active	street	\N	\N	{food_water}	g0.01:5136:3575	محلهٔ نمونهٔ سیمای ایران	2026-11-15 12:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:54.655359+00	2026-12-19 12:01:54.655359+00	\N
00000000-0000-4000-8000-000000000115	لیمو	unknown	unknown	\N	active	street	\N	\N	{adoption}	g0.01:5136:3575	محلهٔ نمونهٔ سیمای ایران	2026-11-15 12:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:54.655359+00	2026-12-19 12:01:54.655359+00	\N
00000000-0000-4000-8000-000000000116	ملوس	unknown	unknown	\N	active	street	\N	\N	{food_water}	g0.01:5135:3575	محلهٔ نمونهٔ سیمای ایران	2026-11-15 12:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:54.655359+00	2026-12-19 12:01:54.655359+00	\N
00000000-0000-4000-8000-000000000117	هلو	unknown	unknown	\N	active	street	\N	\N	{adoption}	g0.01:5136:3575	محلهٔ نمونهٔ سیمای ایران	2026-11-15 12:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:54.655359+00	2026-12-19 12:01:54.655359+00	\N
00000000-0000-4000-8000-000000000118	پینو	unknown	unknown	\N	active	street	\N	\N	{food_water}	g0.01:5136:3575	محلهٔ نمونهٔ سیمای ایران	2026-11-15 12:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:54.655359+00	2026-12-19 12:01:54.655359+00	\N
00000000-0000-4000-8000-000000000119	تپلی	unknown	unknown	\N	active	street	\N	\N	{adoption}	g0.01:5136:3575	محلهٔ نمونهٔ سیمای ایران	2026-11-15 12:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:54.655359+00	2026-12-19 12:01:54.655359+00	\N
00000000-0000-4000-8000-000000000120	آبی	unknown	unknown	\N	active	street	\N	\N	{food_water}	g0.01:5136:3575	محلهٔ نمونهٔ سیمای ایران	2026-11-15 12:00:00+00	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:54.655359+00	2026-12-19 12:01:54.655359+00	\N
\.


ALTER TABLE public.cats ENABLE TRIGGER ALL;

--
-- Data for Name: colonies; Type: TABLE DATA; Schema: public; Owner: -
--

ALTER TABLE public.colonies DISABLE TRIGGER ALL;

COPY public.colonies (id, name, public_cell_id, public_area_label, location, created_by, version, created_at, archived_at) FROM stdin;
dacd92ee-d07f-4503-8f6b-eaa52c387d76	کلونی نمونهٔ 1	g0.01:5138:3570	محلهٔ نمونهٔ الف	010100000065BB5085B1B1494036CD1ACDAED94140	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:20.676185+00	\N
41cd7d4d-254c-4494-b06b-9c596efe7157	کلونی نمونهٔ 2	g0.01:5139:3569	محلهٔ نمونهٔ ب	0101000000463662580EB249401748082A7BD84140	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:20.676185+00	\N
e72fb0fd-ec4c-429d-ac37-c450a97d4785	کلونی نمونهٔ 3	g0.01:5139:3567	محلهٔ نمونهٔ ج	0101000000D5F85CD802B249402BF69074DBD64140	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:20.676185+00	\N
c2f5730e-eeac-450c-8d0b-3d9bcc85f83a	کلونی نمونهٔ 4	g0.01:5139:3567	محلهٔ نمونهٔ د	01010000004636B4ED95B2494073D7F46007D64140	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:20.676185+00	\N
1b424fc2-c6a0-452c-8a62-114ca5f83867	کلونی نمونهٔ 5	g0.01:5140:3567	محلهٔ نمونهٔ ه	01010000003C5FE54984B34940EEEB73ED8BD64140	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:20.676185+00	\N
\.


ALTER TABLE public.colonies ENABLE TRIGGER ALL;

--
-- Data for Name: help_requests; Type: TABLE DATA; Schema: public; Owner: -
--

ALTER TABLE public.help_requests DISABLE TRIGGER ALL;

COPY public.help_requests (id, cat_id, colony_id, reporter_id, need_type, urgency, status, description, triage_owner_id, deadline_at, resolved_at, resolution_note, version, created_at) FROM stdin;
d874dfa2-2586-4e16-b016-455254c7184a	29c4d9a2-816e-482e-95a7-824d4d230297	\N	62b07652-470d-4d23-8be3-9822bb93f872	transport_to_vet	high	triaged	درخواست نمونه برای انتقال به کلینیک	032c9c4c-b93d-4377-aa21-332bee1059e4	\N	\N	\N	0	2026-12-19 12:01:20.676185+00
\.


ALTER TABLE public.help_requests ENABLE TRIGGER ALL;

--
-- Data for Name: missions; Type: TABLE DATA; Schema: public; Owner: -
--

ALTER TABLE public.missions DISABLE TRIGGER ALL;

COPY public.missions (id, help_request_id, type, status, capacity, accepted_count, required_capability, area_cell_id, due_at, created_by, version, created_at) FROM stdin;
1760cb28-383f-4504-a0f8-364292de1d30	d874dfa2-2586-4e16-b016-455254c7184a	transport	full	2	2	transport	\N	2026-12-20 00:00:00+00	032c9c4c-b93d-4377-aa21-332bee1059e4	0	2026-12-19 12:01:20.676185+00
714c6d25-64c1-4cc4-bce9-ffbcd4a283d6	d874dfa2-2586-4e16-b016-455254c7184a	feeding	open	3	0	\N	\N	\N	032c9c4c-b93d-4377-aa21-332bee1059e4	0	2026-12-19 12:01:20.676185+00
\.


ALTER TABLE public.missions ENABLE TRIGGER ALL;

--
-- Data for Name: assignments; Type: TABLE DATA; Schema: public; Owner: -
--

ALTER TABLE public.assignments DISABLE TRIGGER ALL;

COPY public.assignments (id, mission_id, user_id, role, status, accepted_at, ended_at) FROM stdin;
2f207338-2d1c-4296-94c6-d2c8f7578fc4	1760cb28-383f-4504-a0f8-364292de1d30	3311e236-aa9e-4e39-bd14-c932b829e6d5	volunteer	accepted	2026-12-19 12:01:20.676185+00	\N
7469f4d8-535b-4dc3-a9bd-07de37b2662b	1760cb28-383f-4504-a0f8-364292de1d30	f4500021-1828-4ef7-9896-8f96588b7290	volunteer	accepted	2026-12-19 12:01:20.676185+00	\N
\.


ALTER TABLE public.assignments ENABLE TRIGGER ALL;

--
-- Data for Name: caregiver_profiles; Type: TABLE DATA; Schema: public; Owner: -
--

ALTER TABLE public.caregiver_profiles DISABLE TRIGGER ALL;

COPY public.caregiver_profiles (id, user_id, service_kinds, modes, public_cell_id, public_area_label, location, capacity, pricing_type, price_minor, currency, price_unit, home_conditions, bio, status, reviewed_by, reviewed_at, review_reason, version, created_at, updated_at) FROM stdin;
2ea0af60-66e8-43a9-b97d-ced6ef3a1f53	0bf72075-3cb0-406f-9103-986d32d790a8	{foster,sitting}	{host_home}	g0.01:5138:3568	محلهٔ نمونهٔ الف	\N	2	free	\N	\N	\N	{"children": false, "otherPets": false, "medication": ["oral"], "postOpCare": true}	\N	published	13d2af85-5b0d-4495-ba59-f2b7f5bc725d	2026-12-17 00:00:00+00	\N	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00
931ece40-c738-4eea-b0c0-251be5058022	62b07652-470d-4d23-8be3-9822bb93f872	{sitting}	{home_visit}	\N	\N	\N	1	free	\N	\N	\N	{}	\N	pending_review	\N	\N	\N	0	2026-12-19 12:01:20.676185+00	2026-12-19 12:01:20.676185+00
\.


ALTER TABLE public.caregiver_profiles ENABLE TRIGGER ALL;

--
-- Data for Name: cat_relationships; Type: TABLE DATA; Schema: public; Owner: -
--

ALTER TABLE public.cat_relationships DISABLE TRIGGER ALL;

COPY public.cat_relationships (id, from_cat_id, to_cat_id, type, status, created_by, created_at) FROM stdin;
71be3f99-ef8c-43cd-abfc-0a320d41e60c	1b4b6845-4abb-43b7-9545-433ea788bc21	1b1bf7d9-b719-4edb-b925-966d57e0c552	mother_of	pending	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-19 12:01:20.676185+00
\.


ALTER TABLE public.cat_relationships ENABLE TRIGGER ALL;

--
-- Data for Name: clinics; Type: TABLE DATA; Schema: public; Owner: -
--

ALTER TABLE public.clinics DISABLE TRIGGER ALL;

COPY public.clinics (id, name, public_address, location, timezone, opening_hours, services, public_phone, contact_consent, verified_status, version, created_at) FROM stdin;
d9ec29ea-9f46-4d22-9840-4de82d1ab4f1	کلینیک نمونهٔ 1	نشانی نمونهٔ 1	010100000032086D28BFB2494088855E70B2D44140	Asia/Tehran	[]	{vaccination,sterilization}	\N	\N	verified	0	2026-12-19 12:01:20.676185+00
d94828a6-3398-42c4-9c25-fd95e5a76e75	کلینیک نمونهٔ 2	نشانی نمونهٔ 2	0101000000E04FF84627AE49404A7B29D850D34140	Asia/Tehran	[]	{vaccination,sterilization}	\N	\N	verified	0	2026-12-19 12:01:20.676185+00
8b159cf2-a008-415a-9ec1-7914f1faa209	کلینیک نمونهٔ 3	نشانی نمونهٔ 3	0101000000B7F3A2A769B349402BF62F6C25DC4140	Asia/Tehran	[]	{vaccination,sterilization}	\N	\N	unverified	0	2026-12-19 12:01:20.676185+00
\.


ALTER TABLE public.clinics ENABLE TRIGGER ALL;

--
-- Data for Name: colony_caretakers; Type: TABLE DATA; Schema: public; Owner: -
--

ALTER TABLE public.colony_caretakers DISABLE TRIGGER ALL;

COPY public.colony_caretakers (colony_id, user_id, since) FROM stdin;
dacd92ee-d07f-4503-8f6b-eaa52c387d76	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-19 12:01:20.676185+00
41cd7d4d-254c-4494-b06b-9c596efe7157	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-19 12:01:20.676185+00
e72fb0fd-ec4c-429d-ac37-c450a97d4785	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-19 12:01:20.676185+00
\.


ALTER TABLE public.colony_caretakers ENABLE TRIGGER ALL;

--
-- Data for Name: colony_memberships; Type: TABLE DATA; Schema: public; Owner: -
--

ALTER TABLE public.colony_memberships DISABLE TRIGGER ALL;

COPY public.colony_memberships (id, colony_id, cat_id, valid_from, valid_to, status, created_by, created_at) FROM stdin;
07547ac6-6b84-4b06-8b0c-703a10870e07	dacd92ee-d07f-4503-8f6b-eaa52c387d76	1b4b6845-4abb-43b7-9545-433ea788bc21	2026-11-07 08:00:00+00	\N	verified	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-19 12:01:20.676185+00
667bdd34-886a-427d-bd0e-186daa54d6ba	41cd7d4d-254c-4494-b06b-9c596efe7157	1b1bf7d9-b719-4edb-b925-966d57e0c552	2026-11-07 08:00:00+00	\N	verified	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-19 12:01:20.676185+00
87fe63f3-55c8-4a94-9066-a523218fa9dc	e72fb0fd-ec4c-429d-ac37-c450a97d4785	d196f2ea-82a7-4644-a66f-658762c7930f	2026-11-07 08:00:00+00	\N	verified	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-19 12:01:20.676185+00
5f9a0f3b-51ff-485d-b929-6b0c17f8f86d	c2f5730e-eeac-450c-8d0b-3d9bcc85f83a	29c4d9a2-816e-482e-95a7-824d4d230297	2026-11-07 08:00:00+00	\N	verified	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-19 12:01:20.676185+00
8f3dd2ba-c678-479e-977e-1070e348fd31	1b424fc2-c6a0-452c-8a62-114ca5f83867	fc79888e-14f5-483d-a1a7-c4f7e922337b	2026-11-07 08:00:00+00	\N	verified	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-19 12:01:20.676185+00
be5d265d-7488-4c9d-8a72-8b10021a97e4	dacd92ee-d07f-4503-8f6b-eaa52c387d76	55321fe8-a6ff-4282-b45d-4f35533e6d83	2026-11-07 08:00:00+00	\N	verified	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-19 12:01:20.676185+00
9d75d614-6788-4fa7-bc78-9ccace89fd7a	41cd7d4d-254c-4494-b06b-9c596efe7157	7a09e78a-2f72-4665-ae51-d2ef3f48e7fd	2026-11-07 08:00:00+00	\N	verified	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-19 12:01:20.676185+00
8d1123db-4b53-410f-8990-325a09a1ef98	e72fb0fd-ec4c-429d-ac37-c450a97d4785	2557d8b4-f9fa-4495-bc46-dc5b2def9180	2026-11-07 08:00:00+00	\N	verified	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-19 12:01:20.676185+00
90000631-e79b-4fce-a006-c097a181a13c	c2f5730e-eeac-450c-8d0b-3d9bcc85f83a	8732e453-bd93-4188-91f8-f26799e019db	2026-11-07 08:00:00+00	\N	verified	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-19 12:01:20.676185+00
43302bac-d88f-4462-893a-74a1dc98e0db	1b424fc2-c6a0-452c-8a62-114ca5f83867	7bef662b-a2b2-4e1f-acc3-28b70bfa923e	2026-11-07 08:00:00+00	\N	verified	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-19 12:01:20.676185+00
77bfab41-68df-4be4-96a4-f9973759ea2c	dacd92ee-d07f-4503-8f6b-eaa52c387d76	7bc26982-3614-45f0-b150-9fe8ad1304fa	2026-11-07 08:00:00+00	\N	verified	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-19 12:01:20.676185+00
bc6af8fa-b13f-4d3f-bdb9-4b7d85b2a328	41cd7d4d-254c-4494-b06b-9c596efe7157	1df0489a-e906-41b6-8ede-462a1456c67a	2026-11-07 08:00:00+00	\N	verified	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-19 12:01:20.676185+00
6012c6ef-c6be-452d-b419-a27e7517d2b2	e72fb0fd-ec4c-429d-ac37-c450a97d4785	9d24c2c9-ff20-48fd-a424-99b9162c21c6	2026-11-07 08:00:00+00	\N	verified	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-19 12:01:20.676185+00
98bf2e5f-f905-48cd-a062-185f02a8d131	c2f5730e-eeac-450c-8d0b-3d9bcc85f83a	f87060e4-965a-48f7-8029-17422baf206c	2026-11-07 08:00:00+00	\N	verified	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-19 12:01:20.676185+00
c30964b1-45c9-4440-b7af-da547db1c6b1	1b424fc2-c6a0-452c-8a62-114ca5f83867	7acc1265-8942-477a-974e-75137b78cdd1	2026-11-07 08:00:00+00	\N	verified	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-19 12:01:20.676185+00
\.


ALTER TABLE public.colony_memberships ENABLE TRIGGER ALL;

--
-- Data for Name: groups; Type: TABLE DATA; Schema: public; Owner: -
--

ALTER TABLE public.groups DISABLE TRIGGER ALL;

COPY public.groups (id, name, description, scope, visibility, area_cell_id, created_by, version, created_at) FROM stdin;
176a4fa3-7758-43c1-a76b-ee80ffe73757	گروه نمونهٔ سراسری	\N	public	open	\N	13d2af85-5b0d-4495-ba59-f2b7f5bc725d	0	2026-12-19 12:01:20.676185+00
7ea892f9-d146-416d-9f35-e83994a82940	گروه نمونهٔ محلهٔ الف	\N	local	request	g0.01:5138:3568	3311e236-aa9e-4e39-bd14-c932b829e6d5	0	2026-12-19 12:01:20.676185+00
2d960cba-1c6d-4e6d-a12d-85bd30ae85f1	گروه نمونهٔ حمل‌ونقل	\N	public	request	\N	f4500021-1828-4ef7-9896-8f96588b7290	0	2026-12-19 12:01:20.676185+00
c89ec183-28b7-4a04-a3f8-387d774ac9f8	گروه نمونهٔ پنهان	\N	local	hidden	\N	13d2af85-5b0d-4495-ba59-f2b7f5bc725d	0	2026-12-19 12:01:20.676185+00
\.


ALTER TABLE public.groups ENABLE TRIGGER ALL;

--
-- Data for Name: group_memberships; Type: TABLE DATA; Schema: public; Owner: -
--

ALTER TABLE public.group_memberships DISABLE TRIGGER ALL;

COPY public.group_memberships (id, group_id, user_id, role, status, joined_at, left_at, created_at) FROM stdin;
595de5bf-1fc2-4630-89d4-ae481f5509ae	176a4fa3-7758-43c1-a76b-ee80ffe73757	13d2af85-5b0d-4495-ba59-f2b7f5bc725d	admin	active	2026-11-28 04:00:00+00	\N	2026-12-19 12:01:20.676185+00
60b92153-2a22-410b-8a4d-c699e6b3d7e0	176a4fa3-7758-43c1-a76b-ee80ffe73757	3311e236-aa9e-4e39-bd14-c932b829e6d5	member	active	2026-12-02 08:00:00+00	\N	2026-12-19 12:01:20.676185+00
2b408f56-bd53-4f45-8418-8ef89154012c	7ea892f9-d146-416d-9f35-e83994a82940	3311e236-aa9e-4e39-bd14-c932b829e6d5	moderator	active	2026-12-06 12:00:00+00	\N	2026-12-19 12:01:20.676185+00
7b359f1c-2389-4585-ba30-974e7b28e819	7ea892f9-d146-416d-9f35-e83994a82940	f4500021-1828-4ef7-9896-8f96588b7290	member	requested	\N	\N	2026-12-19 12:01:20.676185+00
1d32f512-f6c2-44ae-b668-ca813b469441	2d960cba-1c6d-4e6d-a12d-85bd30ae85f1	f4500021-1828-4ef7-9896-8f96588b7290	admin	active	2026-12-10 16:00:00+00	\N	2026-12-19 12:01:20.676185+00
7463d362-934d-49ec-94f7-f93e2310129c	c89ec183-28b7-4a04-a3f8-387d774ac9f8	13d2af85-5b0d-4495-ba59-f2b7f5bc725d	admin	active	2026-12-14 20:00:00+00	\N	2026-12-19 12:01:20.676185+00
\.


ALTER TABLE public.group_memberships ENABLE TRIGGER ALL;

--
-- Data for Name: notifications; Type: TABLE DATA; Schema: public; Owner: -
--

ALTER TABLE public.notifications DISABLE TRIGGER ALL;

COPY public.notifications (id, recipient_id, event_type, dedupe_key, payload, read_at, created_at) FROM stdin;
10c67b78-c08d-4848-a1a5-60c5bba4550e	3311e236-aa9e-4e39-bd14-c932b829e6d5	mission.accepted	sample-event-1:3311e236-aa9e-4e39-bd14-c932b829e6d5	{"missionId": "1760cb28-383f-4504-a0f8-364292de1d30"}	\N	2026-12-19 12:01:20.676185+00
\.


ALTER TABLE public.notifications ENABLE TRIGGER ALL;

--
-- Data for Name: notification_deliveries; Type: TABLE DATA; Schema: public; Owner: -
--

ALTER TABLE public.notification_deliveries DISABLE TRIGGER ALL;

COPY public.notification_deliveries (id, notification_id, channel, status, attempts, last_error, next_attempt_at, sent_at) FROM stdin;
137fed5c-c450-4d1b-bd94-8e1a38d67ce5	10c67b78-c08d-4848-a1a5-60c5bba4550e	in_app	sent	1	\N	\N	2026-12-18 23:00:00+00
c484e0c9-3f65-4daf-a3f4-4db97c39a97b	10c67b78-c08d-4848-a1a5-60c5bba4550e	email	failed	3	sample: provider not configured	\N	\N
\.


ALTER TABLE public.notification_deliveries ENABLE TRIGGER ALL;

--
-- Data for Name: professional_credentials; Type: TABLE DATA; Schema: public; Owner: -
--

ALTER TABLE public.professional_credentials DISABLE TRIGGER ALL;

COPY public.professional_credentials (id, user_id, profession, evidence_media_id, status, verified_by, verified_at, expires_at, created_at) FROM stdin;
5cd20918-1add-4626-9fec-49c4bae7ec13	032c9c4c-b93d-4377-aa21-332bee1059e4	veterinarian	\N	verified	13d2af85-5b0d-4495-ba59-f2b7f5bc725d	2026-12-09 00:00:00+00	\N	2026-12-19 12:01:20.676185+00
94235e5a-4a36-4c5d-affa-c0e29dc5125b	151f8c1b-464d-4883-be24-182cdc9f595d	veterinarian	\N	pending	\N	\N	\N	2026-12-19 12:01:20.676185+00
\.


ALTER TABLE public.professional_credentials ENABLE TRIGGER ALL;

--
-- Data for Name: sightings; Type: TABLE DATA; Schema: public; Owner: -
--

ALTER TABLE public.sightings DISABLE TRIGGER ALL;

COPY public.sightings (id, cat_id, observer_id, observed_at, "precision", location, public_cell_id, note, created_at) FROM stdin;
9dacb404-82d6-4a07-a5d1-ca5af5fe0b32	1b4b6845-4abb-43b7-9545-433ea788bc21	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-18 23:00:00+00	approximate	0101000000AC9C8CE546B3494036CDE78B75D84140	g0.01:5140:3569	\N	2026-12-19 12:01:20.676185+00
b15756eb-9d84-4010-a4fe-95f7e251ef3f	1b1bf7d9-b719-4edb-b925-966d57e0c552	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-18 20:00:00+00	approximate	01010000008340A25AA1B14940CF66E2B66AD64140	g0.01:5138:3567	\N	2026-12-19 12:01:20.676185+00
6b2b7d36-4b0b-4ed8-9a7e-168508a292a5	d196f2ea-82a7-4644-a66f-658762c7930f	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-18 17:00:00+00	approximate	01010000003C5F144EFFB04940A60A5CC95EDA4140	g0.01:5138:3570	\N	2026-12-19 12:01:20.676185+00
c807ae97-68db-455a-bb94-83c9f146cc23	29c4d9a2-816e-482e-95a7-824d4d230297	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-18 14:00:00+00	approximate	0101000000FE54B21131B449400D71B30EAAD84140	g0.01:5140:3569	\N	2026-12-19 12:01:20.676185+00
db3e0f76-2c74-48be-b052-2e5bd046456b	fc79888e-14f5-483d-a1a7-c4f7e922337b	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-18 11:00:00+00	approximate	0101000000500D0EEF18B349409C33C200F4D94140	g0.01:5139:3570	\N	2026-12-19 12:01:20.676185+00
f002fce1-915b-4ff3-9be8-7b0eac9e9b94	55321fe8-a6ff-4282-b45d-4f35533e6d83	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-18 08:00:00+00	approximate	0101000000A2C571A0A8AF494036CDDC5744DA4140	g0.01:5137:3570	\N	2026-12-19 12:01:20.676185+00
097ba738-04b9-4816-9242-f37bce66cb78	7a09e78a-2f72-4665-ae51-d2ef3f48e7fd	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-18 05:00:00+00	approximate	01010000001DDAACEDEBB249402BF6615DFCD54140	g0.01:5139:3567	\N	2026-12-19 12:01:20.676185+00
85feec2b-65be-4790-a02b-3bc18f5260a8	2557d8b4-f9fa-4495-bc46-dc5b2def9180	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-18 02:00:00+00	approximate	010100000079698439A1B34940029AE35780DA4140	g0.01:5140:3570	\N	2026-12-19 12:01:20.676185+00
fb87198f-a93c-424a-93aa-5a04091418bd	8732e453-bd93-4188-91f8-f26799e019db	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-17 23:00:00+00	approximate	01010000003288E6841FB34940D93D8D8192D94140	g0.01:5139:3569	\N	2026-12-19 12:01:20.676185+00
d212ff79-fd5d-4fe5-9a2b-2e16b94b1984	7bef662b-a2b2-4e1f-acc3-28b70bfa923e	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-17 20:00:00+00	approximate	01010000006F92A2DDA6B24940C58FE60DAFD64140	g0.01:5139:3567	\N	2026-12-19 12:01:20.676185+00
e5ae6284-0d0b-49dd-b8fd-de2e1cde60ef	7bc26982-3614-45f0-b150-9fe8ad1304fa	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-17 17:00:00+00	approximate	0101000000FE54C5BD1AB149404A7B810163D64140	g0.01:5138:3567	\N	2026-12-19 12:01:20.676185+00
07b1dae7-f4f3-4d4d-9a6c-c22adbe06a7d	1df0489a-e906-41b6-8ede-462a1456c67a	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-17 14:00:00+00	approximate	01010000008340CC8E8DAF494036CD6A7FB2D64140	g0.01:5137:3567	\N	2026-12-19 12:01:20.676185+00
7e398258-ba71-45ea-88fc-2ce375ae6955	9d24c2c9-ff20-48fd-a424-99b9162c21c6	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-17 11:00:00+00	approximate	0101000000092C9BA2A9B049408885E27724D64140	g0.01:5138:3567	\N	2026-12-19 12:01:20.676185+00
828fb9ff-4584-4cd2-921f-b5063df9bbfd	f87060e4-965a-48f7-8029-17422baf206c	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-17 08:00:00+00	approximate	010100000065BBE2E94CB24940EEEB090039D64140	g0.01:5139:3567	\N	2026-12-19 12:01:20.676185+00
3285e634-7565-4d4f-8fda-6ab7cc1b1c44	7acc1265-8942-477a-974e-75137b78cdd1	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-17 05:00:00+00	approximate	0101000000EAA6013F8FB24940B0E19B0016DA4140	g0.01:5139:3570	\N	2026-12-19 12:01:20.676185+00
2d07f9fa-d099-4780-a632-edfb911ed879	cf9881a3-41e5-4271-a910-866a61d8c298	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-17 02:00:00+00	approximate	010100000098EE37E957AF4940C58F3427E0D74140	g0.01:5136:3568	\N	2026-12-19 12:01:20.676185+00
cb165763-9483-4948-a0e5-16ac7db5ce6f	cabef1d2-a54c-4746-913b-5893ad0a129f	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-16 23:00:00+00	approximate	010100000065BB2181B2AF49405452A32E32DA4140	g0.01:5137:3570	\N	2026-12-19 12:01:20.676185+00
5e76a228-2031-454b-8a11-d6e99d426420	a8165b15-2277-4332-9119-e5fc4fe2153d	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-16 20:00:00+00	approximate	0101000000E0CFF44A85B149408885B7BB20D74140	g0.01:5138:3568	\N	2026-12-19 12:01:20.676185+00
fb0f7872-17c5-4d91-9aa4-da1343e234ef	fc8816a5-8604-4019-aad9-c2821c6a36d5	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-16 17:00:00+00	approximate	0101000000B773D2BEDBB34940A60A2C3F0CD74140	g0.01:5140:3568	\N	2026-12-19 12:01:20.676185+00
6f3cb959-c333-46c9-bb78-6fb3083e5546	f09d0155-60e7-461b-a9f8-aaa3ac3d7623	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-16 14:00:00+00	approximate	0101000000092CE65D7EB1494073D769FB69D94140	g0.01:5138:3569	\N	2026-12-19 12:01:20.676185+00
268cb7f3-150c-4dea-958d-f75b9c11f5d2	cfb00453-3678-4567-8b1e-b5fa7bfe2df4	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-16 11:00:00+00	approximate	01010000003288324F40B44940F8C25461FBD84140	g0.01:5140:3569	\N	2026-12-19 12:01:20.676185+00
bad3b6ef-2e45-4981-9cab-e1eff0be2204	c2ae6d00-e046-4a90-a341-49916bb6ef7e	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-16 08:00:00+00	approximate	0101000000500DE367E7AF4940B0E1DAE2DCD54140	g0.01:5137:3567	\N	2026-12-19 12:01:20.676185+00
d50e9442-1af6-4529-9162-67e3f62b95f7	577040a1-ac20-4484-b3d2-67950b3de2b2	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-16 05:00:00+00	approximate	010100000079697F2E05B04940EEEB5AE937D74140	g0.01:5137:3568	\N	2026-12-19 12:01:20.676185+00
394deb02-030e-4df1-b266-18164232529d	c23b5ded-b18f-4270-b21a-61a3b5791781	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-16 02:00:00+00	approximate	01010000008340B8F7F9B249409C33CD4174DA4140	g0.01:5139:3570	\N	2026-12-19 12:01:20.676185+00
c1d509f5-2a5b-4f6f-bbd1-3ed3bd917cee	877366da-f40a-4ca5-a5a0-8236f7c9a229	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-15 23:00:00+00	approximate	010100000027B1520848AF4940925CE231E0D94140	g0.01:5136:3570	\N	2026-12-19 12:01:20.676185+00
058be177-8404-4a7b-ad58-c395a0653c01	dd6983fe-7651-485f-89cf-f2d2619f5e6f	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-15 20:00:00+00	approximate	01010000003C5FFF88F7AF494088855F17AED64140	g0.01:5137:3567	\N	2026-12-19 12:01:20.676185+00
8063dd25-1b2c-4b2d-bd48-e1590a6f1458	a2a02017-6877-4dda-8265-51ca2c2bd2d3	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-15 17:00:00+00	approximate	0101000000F47D31FA66B14940029AD61637D94140	g0.01:5138:3569	\N	2026-12-19 12:01:20.676185+00
9178769a-dc89-40a1-9689-12214c249eae	fb051823-ce2e-4893-87ba-72c3b1efde84	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-15 14:00:00+00	approximate	0101000000CB21D7A2D0B149406900EE0C5AD64140	g0.01:5138:3567	\N	2026-12-19 12:01:20.676185+00
17361981-18e9-46eb-8ac1-79127a3a18bf	86aff8dd-4008-42e2-89bb-bb231424428c	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-15 11:00:00+00	approximate	01010000007969B5EF01B14940CF662DEB96D84140	g0.01:5138:3569	\N	2026-12-19 12:01:20.676185+00
d166981f-3281-4efc-9bda-fcb29537a028	f10430a5-6ca1-484e-96c0-3c80ada986ac	3311e236-aa9e-4e39-bd14-c932b829e6d5	2026-12-15 08:00:00+00	approximate	0101000000EAA6C4527BB34940A60ADF42C0D94140	g0.01:5140:3570	\N	2026-12-19 12:01:20.676185+00
\.


ALTER TABLE public.sightings ENABLE TRIGGER ALL;

--
-- Data for Name: user_private; Type: TABLE DATA; Schema: public; Owner: -
--

ALTER TABLE public.user_private DISABLE TRIGGER ALL;

COPY public.user_private (user_id, first_name, last_name, verified_email, consent_version, updated_at) FROM stdin;
13d2af85-5b0d-4495-ba59-f2b7f5bc725d	نام نمونه 1	نمونه	sample_admin@example.invalid	\N	2026-12-19 12:01:20.676185+00
032c9c4c-b93d-4377-aa21-332bee1059e4	نام نمونه 2	نمونه	sample_vet@example.invalid	\N	2026-12-19 12:01:20.676185+00
151f8c1b-464d-4883-be24-182cdc9f595d	نام نمونه 3	نمونه	sample_vet_pending@example.invalid	\N	2026-12-19 12:01:20.676185+00
3311e236-aa9e-4e39-bd14-c932b829e6d5	نام نمونه 4	نمونه	sample_volunteer_1@example.invalid	\N	2026-12-19 12:01:20.676185+00
f4500021-1828-4ef7-9896-8f96588b7290	نام نمونه 5	نمونه	sample_volunteer_2@example.invalid	\N	2026-12-19 12:01:20.676185+00
62b07652-470d-4d23-8be3-9822bb93f872	نام نمونه 6	نمونه	sample_volunteer_3@example.invalid	\N	2026-12-19 12:01:20.676185+00
0bf72075-3cb0-406f-9103-986d32d790a8	نام نمونه 7	نمونه	sample_caregiver@example.invalid	\N	2026-12-19 12:01:20.676185+00
5f9c49ea-507c-4be8-9d3a-3923fc20b4d6	نام نمونه 8	نمونه	sample_owner@example.invalid	\N	2026-12-19 12:01:20.676185+00
9cdfdda8-993f-4ced-8b62-1d5943b91629	نام نمونه 9	نمونه	sample_new_user@example.invalid	\N	2026-12-19 12:01:20.676185+00
7801936f-b6d2-4a9b-9d5e-3e61bcafb4aa	نام نمونه 10	نمونه	sample_suspended@example.invalid	\N	2026-12-19 12:01:20.676185+00
\.


ALTER TABLE public.user_private ENABLE TRIGGER ALL;

--
-- Data for Name: volunteer_capabilities; Type: TABLE DATA; Schema: public; Owner: -
--

ALTER TABLE public.volunteer_capabilities DISABLE TRIGGER ALL;

COPY public.volunteer_capabilities (id, user_id, capability, availability, area_cell_id, area_center, capacity, created_at) FROM stdin;
09a1d00b-0fc0-4bbb-a64a-ab99cab7ebcd	3311e236-aa9e-4e39-bd14-c932b829e6d5	feeding	\N	\N	\N	3	2026-12-19 12:01:20.676185+00
a5c3f821-97ce-4e12-adc1-1364ce60c16a	3311e236-aa9e-4e39-bd14-c932b829e6d5	transport	\N	\N	\N	1	2026-12-19 12:01:20.676185+00
8ceeb426-8220-474f-88f4-5195f9cb4e01	f4500021-1828-4ef7-9896-8f96588b7290	transport	\N	\N	\N	2	2026-12-19 12:01:20.676185+00
3a7eb7be-2683-47bf-ac7f-0f33c1806e01	62b07652-470d-4d23-8be3-9822bb93f872	trapping	\N	\N	\N	1	2026-12-19 12:01:20.676185+00
16673aae-b305-4434-9303-a570bc8f7b81	0bf72075-3cb0-406f-9103-986d32d790a8	foster	\N	\N	\N	2	2026-12-19 12:01:20.676185+00
\.


ALTER TABLE public.volunteer_capabilities ENABLE TRIGGER ALL;

--
-- PostgreSQL database dump complete
--

\unrestrict T84exv4rRKtjeLT8DPZW6ncYVkTR6KG2QhhnHG7mIQJdA9g23nb429SYaGjxrw6
