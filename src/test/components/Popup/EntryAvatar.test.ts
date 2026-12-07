import "mocha";
import * as chai from "chai";
import "chai/register-should";
import * as sinon from "sinon";

import { mount } from "@vue/test-utils";
import { nextTick } from "vue";

import EntryAvatar from "../../../components/Popup/EntryAvatar.vue";
import { clearIconCache, iconStatus } from "../../../siteIconCache";
import { useMenuStore } from "../../../store/Menu";
import { createTestPinia, mountOptions } from "../../vue-helper";

mocha.setup("bdd");

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

describe("EntryAvatar", () => {
  beforeEach(() => clearIconCache());

  afterEach(() => {
    sinon.restore();
    clearIconCache();
  });

  function mountAvatar(issuer: string, hash?: string) {
    const pinia = createTestPinia();
    const wrapper = mount(EntryAvatar, {
      ...mountOptions(pinia),
      props: { issuer, hash },
    });
    return { pinia, wrapper };
  }

  it("should show the icon of the site once it is loaded", async () => {
    const { wrapper } = mountAvatar("GitHub::github.com");
    const image = wrapper.find("img");
    chai
      .expect(image.attributes("src"))
      .to.equal("https://github.com/favicon.ico");
    wrapper.text().should.equal("G");
    image.classes().should.not.include("loaded");

    await image.trigger("load");

    image.classes().should.include("loaded");
    wrapper.classes().should.include("site-icon");
    wrapper.text().should.equal("");
  });

  it("should show the letter when the icon fails to load", async () => {
    const { wrapper } = mountAvatar("GitHub::github.com");

    await wrapper.find("img").trigger("error");

    wrapper.find("img").exists().should.equal(false);
    wrapper.text().should.equal("G");
  });

  it("should show the letter without a site", () => {
    const { wrapper } = mountAvatar("GitHub");
    wrapper.find("img").exists().should.equal(false);
    wrapper.text().should.equal("G");
  });

  it("should not load the icon of an address that is not a plain domain", () => {
    for (const issuer of ["Router::192.168.1.1", "Evil::a@10.0.0.5"]) {
      const { wrapper } = mountAvatar(issuer);
      wrapper.find("img").exists().should.equal(false);
    }
  });

  it("should show the letter for an account with its website icon turned off", async () => {
    const { pinia, wrapper } = mountAvatar("GitHub::github.com", "first");
    useMenuStore(pinia).siteIconsOff = ["second"];
    await nextTick();
    wrapper.find("img").exists().should.equal(true);

    useMenuStore(pinia).siteIconsOff = ["first"];
    await nextTick();

    wrapper.find("img").exists().should.equal(false);
    wrapper.text().should.equal("G");
  });

  it("should show the letter when the website icons are turned off", async () => {
    const { pinia, wrapper } = mountAvatar("GitHub::github.com");
    await wrapper.find("img").trigger("load");

    useMenuStore(pinia).siteIcons = false;
    await nextTick();

    wrapper.find("img").exists().should.equal(false);
    wrapper.classes().should.not.include("site-icon");
    wrapper.text().should.equal("G");
  });

  describe("cache", () => {
    function useClock() {
      return sinon.useFakeTimers({
        now: Date.now(),
        toFake: ["setTimeout", "clearTimeout", "Date"],
      });
    }

    async function loadOnce(issuer: string, hash: string) {
      const { wrapper } = mountAvatar(issuer, hash);
      await wrapper.find("img").trigger("load");
      wrapper.unmount();
    }

    async function failOnce(issuer: string, hash: string) {
      const { wrapper } = mountAvatar(issuer, hash);
      await wrapper.find("img").trigger("error");
      wrapper.unmount();
    }

    function rendersImage(issuer: string, hash: string) {
      const { wrapper } = mountAvatar(issuer, hash);
      const exists = wrapper.find("img").exists();
      wrapper.unmount();
      return exists;
    }

    it("should show a loaded icon at once on the next open", async () => {
      await loadOnce("GitHub::github.com", "first");

      const { wrapper } = mountAvatar("GitHub::github.com", "first");
      const image = wrapper.find("img");

      wrapper.classes().should.include("site-icon");
      wrapper.text().should.equal("");
      image.classes().should.include("loaded");
      chai.expect(image.attributes("loading")).to.equal("eager");
      wrapper.unmount();
    });

    it("should load an icon lazily while its result is unknown", () => {
      const { wrapper } = mountAvatar("GitHub::github.com", "first");
      chai.expect(wrapper.find("img").attributes("loading")).to.equal("lazy");
    });

    it("should show the letter when a loaded icon is slow to load again", async () => {
      await loadOnce("GitHub::github.com", "first");
      const clock = useClock();
      const { wrapper } = mountAvatar("GitHub::github.com", "first");

      clock.tick(299);
      await nextTick();
      wrapper.text().should.equal("");

      clock.tick(1);
      await nextTick();
      wrapper.text().should.equal("G");
      wrapper.classes().should.not.include("site-icon");
      wrapper.find("img").classes().should.not.include("loaded");

      await wrapper.find("img").trigger("load");
      wrapper.text().should.equal("");
      wrapper.find("img").classes().should.include("loaded");
    });

    it("should show the letter at once when a loaded icon fails", async () => {
      await loadOnce("GitHub::github.com", "first");
      const { wrapper } = mountAvatar("GitHub::github.com", "first");

      await wrapper.find("img").trigger("error");

      wrapper.find("img").exists().should.equal(false);
      wrapper.classes().should.not.include("site-icon");
      wrapper.text().should.equal("G");
    });

    it("should retry a failed icon after an hour and a twice failed one after a week", async () => {
      const issuer = "Discord::discord.com";
      const clock = useClock();
      await failOnce(issuer, "first");

      rendersImage(issuer, "first").should.equal(false);
      clock.tick(HOUR - 1);
      rendersImage(issuer, "first").should.equal(false);
      clock.tick(1);
      rendersImage(issuer, "first").should.equal(true);

      await failOnce(issuer, "first");
      clock.tick(7 * DAY - 1);
      rendersImage(issuer, "first").should.equal(false);
      clock.tick(1);
      rendersImage(issuer, "first").should.equal(true);

      await failOnce(issuer, "first");
      clock.tick(DAY);
      rendersImage(issuer, "first").should.equal(false);
    });

    it("should count the failures again once the icon loads", async () => {
      const clock = useClock();
      await failOnce("GitHub::github.com", "first");
      clock.tick(HOUR);
      await loadOnce("GitHub::github.com", "first");
      chai.expect(iconStatus("first", "github.com")).to.equal("ok");

      await failOnce("GitHub::github.com", "first");
      chai.expect(iconStatus("first", "github.com")).to.equal("failed");
      clock.tick(HOUR);

      chai.expect(iconStatus("first", "github.com")).to.equal(null);
    });

    it("should stop waiting for a loaded icon once it loads, fails, changes or goes away", async () => {
      await loadOnce("GitHub::github.com", "first");
      const clock = useClock();
      const finishes: ((
        wrapper: ReturnType<typeof mountAvatar>["wrapper"],
      ) => unknown)[] = [
        (wrapper) => wrapper.find("img").trigger("load"),
        (wrapper) => wrapper.setProps({ issuer: "GitHub::gitlab.com" }),
        (wrapper) => wrapper.unmount(),
        (wrapper) => wrapper.find("img").trigger("error"),
      ];

      for (const finish of finishes) {
        const { wrapper } = mountAvatar("GitHub::github.com", "first");
        clock.countTimers().should.equal(1);

        await finish(wrapper);

        clock.countTimers().should.equal(0);
      }
    });

    it("should not remember a failure while the browser is offline", async () => {
      sinon.stub(navigator, "onLine").get(() => false);

      const { wrapper } = mountAvatar("GitHub::github.com", "first");
      await wrapper.find("img").trigger("error");

      wrapper.text().should.equal("G");
      chai.expect(iconStatus("first", "github.com")).to.equal(null);
    });

    it("should not apply the result of another site of the account", async () => {
      await failOnce("GitHub::github.com", "first");

      const { wrapper } = mountAvatar("GitHub::gitlab.com", "first");

      wrapper.find("img").exists().should.equal(true);
      wrapper.text().should.equal("G");
    });

    it("should keep the results of other accounts apart", async () => {
      await failOnce("GitHub::github.com", "first");

      const { wrapper } = mountAvatar("GitHub::github.com", "second");

      wrapper.find("img").exists().should.equal(true);
    });

    it("should not cache an avatar without an account", async () => {
      const { wrapper } = mountAvatar("GitHub::github.com");
      await wrapper.find("img").trigger("error");

      chai.expect(localStorage.getItem("siteIconCache")).to.equal(null);
    });

    it("should ignore a broken cache", async () => {
      for (const value of [
        "{broken",
        "[]",
        "null",
        "123",
        '{"first":null}',
        '{"first":{"s":1,"ok":"yes"}}',
      ]) {
        localStorage.setItem("siteIconCache", value);

        const { wrapper } = mountAvatar("GitHub::github.com", "first");
        wrapper.find("img").exists().should.equal(true);
        wrapper.text().should.equal("G");
        await wrapper.find("img").trigger("load");
        wrapper.unmount();

        chai.expect(iconStatus("first", "github.com")).to.equal("ok");
      }
    });

    it("should show the icons as before when the storage cannot be used", async () => {
      sinon.stub(Storage.prototype, "getItem").throws(new Error("denied"));
      sinon.stub(Storage.prototype, "setItem").throws(new Error("denied"));

      const loaded = mountAvatar("GitHub::github.com", "first").wrapper;
      loaded.text().should.equal("G");
      await loaded.find("img").trigger("load");
      loaded.text().should.equal("");

      const failed = mountAvatar("GitHub::github.com", "first").wrapper;
      await failed.find("img").trigger("error");
      failed.text().should.equal("G");
    });

    it("should read the result again when the site of the account changes", async () => {
      await loadOnce("GitHub::github.com", "first");
      const { wrapper } = mountAvatar("GitHub::github.com", "first");
      wrapper.text().should.equal("");

      await wrapper.setProps({ issuer: "GitHub::gitlab.com" });

      const image = wrapper.find("img");
      chai
        .expect(image.attributes("src"))
        .to.equal("https://gitlab.com/favicon.ico");
      chai.expect(image.attributes("loading")).to.equal("lazy");
      wrapper.classes().should.not.include("site-icon");
      wrapper.text().should.equal("G");
    });
  });
});
