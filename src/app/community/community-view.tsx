"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useReducer, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { api, message, value, write } from "../caregivers/data";
import { uploadPhoto, validatePhotos } from "../cats/new/cat-data";
import { dateFormat } from "../cats/labels";
import styles from "../cats/cats.module.css";
import { uploadVideo, validateVideos, waitForVideo } from "./video-data";
import communityStyles from "./community.module.css";

type Comment = { id: string; body: string; username: string | null; createdAt: string };
type Video = { url: string; posterUrl: string };
type Post = Comment & { likes: number; liked: boolean; canRemove: boolean; photoUrls: string[]; videos: Video[] };
type Feed = { data: Post[]; meta: { nextCursor: string | null } };
type State = { posts: Post[]; next: string | null; cursor: string | null; revision: number; loading: boolean; error: string };
type Intent = { type: "loaded"; feed: Feed } | { type: "failed"; error: string }
  | { type: "load"; cursor: string | null } | { type: "remove"; id: string } | { type: "reaction"; id: string; liked: boolean };
const endpoint = "community/posts";
const initialState: State = { posts: [], next: null, cursor: null, revision: 0, loading: true, error: "" };

function reduce(state: State, intent: Intent): State {
  switch (intent.type) {
    case "loaded": return { ...state, loading: false, error: "", next: intent.feed.meta.nextCursor,
      posts: state.cursor ? [...state.posts, ...intent.feed.data.filter((post) => !state.posts.some(({ id }) => id === post.id))]
        : intent.feed.data };
    case "failed": return { ...state, loading: false, error: intent.error };
    case "load": return { ...state, cursor: intent.cursor, revision: state.revision + 1, loading: true, error: "" };
    case "remove": return { ...state, posts: state.posts.filter((post) => post.id !== intent.id) };
    case "reaction": return { ...state, posts: state.posts.map((post) => post.id === intent.id && post.liked !== intent.liked
      ? { ...post, liked: intent.liked, likes: post.likes + (intent.liked ? 1 : -1) } : post) };
  }
}

function PostVideo({ video, index }: { video: Video; index: number }) {
  const [failed, setFailed] = useState(false);
  return failed ? <p role="status">ویدئوی {index + 1} در دسترس نیست.</p> :
    <video className={communityStyles.video} controls playsInline preload="none" poster={video.posterUrl} src={video.url}
      aria-label={`ویدئوی ${index + 1} پست`} onError={() => setFailed(true)} />;
}

function PostCard({ post, active, onRemove, onReaction }: {
  post: Post; active: boolean; onRemove: () => void; onReaction: (liked: boolean) => void;
}) {
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [mode, setMode] = useState<"report" | "remove" | null>(null);
  const path = `${endpoint}/${post.id}`;
  async function perform(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try { await task(); } catch (failure) { setError(message(failure)); }
    finally { setBusy(false); }
  }
  const readComments = async () => setComments(await api<Comment[]>(path + "/comments"));

  return <article className={styles.card}>
    <h2>{post.username ?? "عضو جامعه"}</h2>
    <time dateTime={post.createdAt}>{dateFormat.format(new Date(post.createdAt))}</time>
    <p>{post.body}</p>
    {post.photoUrls.length > 0 && <div className={styles.grid}>{post.photoUrls.map((url, index) =>
      <Image key={url} className={styles.photo} src={url} width={640} height={480} alt={`عکس ${index + 1} پست`} unoptimized />)}</div>}
    {post.videos?.length > 0 && <div className={styles.grid}>{post.videos.map((video, index) =>
      <PostVideo key={video.url} video={video} index={index} />)}</div>}
    <p>{post.likes.toLocaleString("fa-IR")} پسند</p>
    <div className={styles.nav}>
      {active && <Button variant="secondary" aria-pressed={post.liked} disabled={busy} onClick={() => void perform(async () => {
        const { liked } = await api<{ liked: boolean }>(path + "/reaction", write("PUT", { liked: !post.liked }));
        onReaction(liked);
      })}>پسندیدن</Button>}
      <Button variant="secondary" aria-expanded={comments !== null} disabled={busy} onClick={() => {
        if (comments !== null) setComments(null);
        else void perform(readComments);
      }}>نظرها</Button>
      {active && <Button variant="secondary" disabled={busy} onClick={() => setMode(post.canRemove ? "remove" : "report")}>
        {post.canRemove ? "حذف پست" : "گزارش پست"}
      </Button>}
    </div>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {mode === "remove" && <div className={styles.nav}>
      <Button disabled={busy} onClick={() => void perform(async () => {
        const response = await fetch("/api/v1/" + path, { method: "DELETE" });
        if (!response.ok) throw new Error();
        onRemove();
      })}>تأیید حذف پست</Button>
      <Button variant="secondary" disabled={busy} onClick={() => setMode(null)}>انصراف</Button>
    </div>}
    {mode === "report" && <form className={styles.form} onSubmit={(event) => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      void perform(async () => {
        await api(path + "/reports", write("POST", { category: value(fields, "category"), description: value(fields, "description") }));
        setMode(null);
        setNotice("گزارش ثبت شد.");
      });
    }}>
      <label>نوع گزارش <select name="category"><option value="abuse">رفتار نامناسب</option><option value="privacy">حریم خصوصی</option><option value="spam">هرزنامه</option><option value="other">سایر</option></select></label>
      <label>توضیح خصوصی <textarea name="description" required minLength={5} maxLength={1000} /></label>
      <Button type="submit" disabled={busy}>ثبت گزارش</Button>
      <Button variant="secondary" disabled={busy} onClick={() => setMode(null)}>انصراف</Button>
    </form>}
    {comments !== null && <section aria-label="نظرهای پست">
      {comments.length ? <ul>{comments.map((comment) => <li key={comment.id}><strong>{comment.username ?? "عضو جامعه"}</strong><p>{comment.body}</p></li>)}</ul>
        : <p>هنوز نظری ثبت نشده است.</p>}
      {active && <form className={styles.form} onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const fields = new FormData(form);
        void perform(async () => {
          await api(path + "/comments", write("POST", { body: value(fields, "body") }));
          form.reset();
          await readComments();
          setNotice("نظر ثبت شد.");
        });
      }}>
        <label>متن نظر <textarea name="body" required maxLength={1000} /></label>
        <Button type="submit" disabled={busy}>ثبت نظر</Button>
      </form>}
    </section>}
  </article>;
}

export function CommunityView({ active }: { active: boolean }) {
  const [state, dispatch] = useReducer(reduce, initialState);
  const [posting, setPosting] = useState<"uploading" | "processing" | "publishing" | null>(null);
  const [problem, setProblem] = useState("");
  const [posted, setPosted] = useState(false);
  const running = useRef<AbortController | null>(null);
  const uploaded = useRef(new WeakMap<File, string>());
  useEffect(() => () => running.current?.abort(), []);
  const { cursor, revision } = state;
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ limit: "12" });
    if (cursor) params.set("cursor", cursor);
    void fetch("/api/v1/" + endpoint + "?" + params, { signal: controller.signal, cache: "no-store" }).then(async (response) => {
      if (!response.ok) throw new Error();
      const feed = await response.json() as Feed;
      if (!controller.signal.aborted) dispatch({ type: "loaded", feed });
    }).catch(() => {
      if (!controller.signal.aborted) dispatch({ type: "failed", error: "دریافت پست‌ها ناموفق بود." });
    });
    return () => controller.abort();
  }, [cursor, revision]);

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const files = Array.from((form.elements.namedItem("photos") as HTMLInputElement).files ?? []);
    const videos = Array.from((form.elements.namedItem("videos") as HTMLInputElement).files ?? []);
    setPosted(false);
    try {
      if (files.length + videos.length > 4) throw new Error("در مجموع حداکثر ۴ عکس یا ویدئو انتخاب کنید.");
      validatePhotos(files);
      validateVideos(videos);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : message(error));
      return;
    }
    const controller = new AbortController();
    running.current = controller;
    const { signal } = controller;
    setPosting("uploading");
    setProblem("");
    try {
      const mediaIds = [];
      const videoIds = [];
      for (const file of videos) {
        signal.throwIfAborted();
        const id = uploaded.current.get(file) ?? await uploadVideo(file, signal);
        uploaded.current.set(file, id);
        videoIds.push(id);
      }
      if (videoIds.length) {
        setPosting("processing");
        for (const id of videoIds) await waitForVideo(id, signal);
      }
      setPosting("uploading");
      for (const file of files) {
        signal.throwIfAborted();
        const id = uploaded.current.get(file) ?? await uploadPhoto(file);
        uploaded.current.set(file, id);
        mediaIds.push(id);
      }
      setPosting("publishing");
      await api(endpoint, { ...write("POST", { body: value(fields, "body"), mediaIds: [...mediaIds, ...videoIds] }), signal });
      form.reset();
      setPosted(true);
      dispatch({ type: "load", cursor: null });
    } catch (error) { if (!signal.aborted) setProblem(message(error)); }
    finally {
      running.current = null;
      if (!signal.aborted) setPosting(null);
    }
  }

  return <>
    {active ? <form className={styles.form} aria-label="انتشار پست" onSubmit={(event) => void publish(event)}>
      <fieldset disabled={posting !== null}>
        <label>متن پست <textarea name="body" required maxLength={2000} /></label>
        <label>عکس‌های عمومی <input name="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple /></label>
        <label>ویدئوهای عمومی <input name="videos" type="file" accept="video/mp4,.mp4" multiple aria-describedby="community-media-limit" /></label>
        <p id="community-media-limit">حداکثر ۴ فایل. هر ویدئو MP4، تا ۲۴ مگابایت و ۳۰ ثانیه.</p>
        <Button type="submit">انتشار پست</Button>
      </fieldset>
      {posting && <p role="status">{posting === "processing" ? "در حال پردازش ویدئو…" :
        posting === "uploading" ? "در حال بارگذاری فایل‌ها…" : "در حال انتشار پست…"}</p>}
      {problem && <p role="alert">{problem}</p>}
      {posted && <p role="status">پست منتشر شد.</p>}
    </form> : <p><Link href="/account">برای انتشار یا تعامل وارد حساب شوید</Link></p>}
    <section aria-labelledby="community-feed">
      <h2 id="community-feed">پست‌های جامعه</h2>
      {state.loading && <p role="status">در حال دریافت پست‌ها…</p>}
      {state.error && <><p role="alert">{state.error}</p><Button onClick={() => dispatch({ type: "load", cursor })}>تلاش دوباره</Button></>}
      {!state.posts.length && !state.loading && !state.error && <p>هنوز پستی ثبت نشده است.</p>}
      <ul className={styles.fundingList}>{state.posts.map((post) => <li key={post.id}>
        <PostCard post={post} active={active} onRemove={() => dispatch({ type: "remove", id: post.id })}
          onReaction={(liked) => dispatch({ type: "reaction", id: post.id, liked })} />
      </li>)}</ul>
      {state.next && !state.error && <Button disabled={state.loading} onClick={() => dispatch({ type: "load", cursor: state.next })}>پست‌های بیشتر</Button>}
    </section>
  </>;
}
