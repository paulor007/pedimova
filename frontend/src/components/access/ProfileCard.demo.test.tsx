import { expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";

import { publicDemoAccount } from "../../auth/demoAccounts";
import { USER_PROFILE, USER_PROFILES } from "../../domain/userProfile";
import { ProfileCard } from "./ProfileCard";

vi.mock("../../config/publicDemo", () => ({ PUBLIC_DEMO: true }));

it.each(USER_PROFILES)(
  "says how to enter as %s in the public demonstration",
  async (profile) => {
    await render(
      <ProfileCard
        profile={profile}
        position={1}
        isCurrent={false}
        isEntering={false}
        isChosen={false}
      />,
    );
    const card = page.getByRole("article", {
      name: USER_PROFILE[profile].label,
    });
    const { username, password } = publicDemoAccount(profile);
    await expect
      .element(card.getByText(username, { exact: true }))
      .toBeVisible();
    await expect
      .element(card.getByText(password, { exact: true }))
      .toBeVisible();
  },
);
