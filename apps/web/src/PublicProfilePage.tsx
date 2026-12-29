import { PUBLIC_HANDLE, type DeviceSummary, type PublicProfile, type PublicStart } from "@gumball/shared";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Button, ErrorMessage, Loading, Note, Section, Select, TextInput } from "./components.js";
import { useFeedback } from "./feedback.js";
import { Layout } from "./Layout.js";
import { describeError, useChange, useDevices, usePublicProfile } from "./queries.js";

type Choice = PublicStart | "private";

function ProfileForm({ profile, devices }: { profile: PublicProfile | null; devices: DeviceSummary[] }) {
  const navigate = useNavigate();
  const { ask } = useFeedback();
  const change = useChange(() => navigate({ to: "/leaderboard" }));
  const [handle, setHandle] = useState(profile?.handle ?? "");
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const isJoined = profile?.isJoined ?? false;
  const countedSince = (id: string) => profile?.devices.find(({ deviceId }) => deviceId === id)?.sharedSince;
  const choiceFor = (id: string): Choice => choices[id] ?? (countedSince(id) ? "unchanged" : "private");
  const chosen = devices.flatMap(({ id }) => {
    const start = choiceFor(id);
    return start === "private" ? [] : [{ id, start }];
  });
  // An unlinked device can go on counting, but not start to.
  const listed = devices.filter((device) => device.isLinked || countedSince(device.id));
  const leave = async () => {
    const isConfirmed = await ask({
      title: "Leave the public leaderboard?",
      body: "Your usage and groups stay as they are.",
      action: "Leave",
    });
    if (isConfirmed) change.mutate({ method: "DELETE", path: "/me/public-profile", message: "You left the leaderboard" });
  };
  return (
    <>
      <form
        className="stack-2"
        style={{ maxWidth: "28rem" }}
        onSubmit={(event) => {
          event.preventDefault();
          change.mutate({
            method: "PUT",
            path: "/me/public-profile",
            body: { handle, devices: chosen },
            message: isJoined ? "Saved" : "You are on the leaderboard",
          });
        }}
      >
        <label className="field">
          Public handle
          <TextInput
            required
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            minLength={PUBLIC_HANDLE.minLength}
            maxLength={PUBLIC_HANDLE.maxLength}
            pattern={PUBLIC_HANDLE.pattern}
            title="Lowercase letters and numbers, with single hyphens or underscores between them"
            value={handle}
            onChange={(event) => setHandle(event.target.value.trim().toLowerCase())}
          />
          <small>Pick something that is not your real name if you want to stay anonymous.</small>
        </label>
        {listed.map((device) => {
          const since = countedSince(device.id);
          return (
            <label key={device.id} className="field">
              {device.name}
              <Select
                value={choiceFor(device.id)}
                onChange={(event) => setChoices({ ...choices, [device.id]: event.target.value as Choice })}
              >
                <option value="private">Does not count</option>
                {since && <option value="unchanged">Counts since {new Date(since).toLocaleDateString()}</option>}
                {device.isLinked && <option value="now">{since ? "Start again from now" : "Count from now on"}</option>}
                {device.isLinked && <option value="30days">Count, including the last 30 days</option>}
              </Select>
            </label>
          );
        })}
        <div className="row">
          <Button type="submit" variant="primary" disabled={change.isPending || (!isJoined && chosen.length === 0)}>
            {isJoined ? "Save" : "Join the leaderboard"}
          </Button>
          <Link className="btn" to="/leaderboard">Cancel</Link>
        </div>
        {!isJoined && chosen.length === 0 && <p className="small muted">Choose at least one device to join.</p>}
      </form>
      {change.isError && <ErrorMessage>{describeError(change.error)}</ErrorMessage>}
      {isJoined && (
        <div style={{ marginTop: 40 }}>
          <Section title="Leave">
            <p>Your entry disappears right away.{!profile?.isHidden && " Others can then take your handle."}</p>
            <div><Button disabled={change.isPending} onClick={leave}>Leave the leaderboard</Button></div>
          </Section>
        </div>
      )}
    </>
  );
}

/** Where someone joins, changes or leaves the public leaderboard. */
export function PublicProfilePage() {
  const profile = usePublicProfile(true);
  const devices = useDevices();
  const isReady = profile.isSuccess && devices.isSuccess;
  return (
    <Layout>
      <section className="stack-2">
        <h1>{profile.data?.isJoined ? "My leaderboard entry" : "Join the public leaderboard"}</h1>
        {profile.data?.isHidden && (
          <Note kind="warn" icon="hidden">
            A moderator has hidden you from the public leaderboard. You can still change or remove your entry, but nobody sees it.
          </Note>
        )}
        <p className="prose">
          Everyone on the internet will see your handle, rank, tokens, cost at API prices and number of active days. Your
          name, email, devices, models and groups stay private.
        </p>
        {(profile.isPending || devices.isPending) && <Loading label="Loading your choices" />}
        {(profile.isError || devices.isError) && <ErrorMessage>Your choices could not be loaded. Reload to try again.</ErrorMessage>}
        {isReady && !profile.data?.isJoined && !devices.data.some(({ isLinked }) => isLinked) ? (
          <Note icon="device">You need a linked computer first. <a href="/#devices">Link this computer</a></Note>
        ) : (
          isReady && <ProfileForm profile={profile.data} devices={devices.data} />
        )}
      </section>
    </Layout>
  );
}
