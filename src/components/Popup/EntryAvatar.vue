<template>
  <span
    :class="{ letter: true, large, 'site-icon': shown }"
    :style="shown ? undefined : { background: issuerColor(issuer) }"
    aria-hidden="true"
    >{{ shown ? "" : issuerLetter(issuer)
    }}<img
      v-if="icon && status !== 'failed' && !failed"
      :class="{ loaded: shown }"
      :src="icon"
      alt=""
      :loading="status === 'ok' ? 'eager' : 'lazy'"
      referrerpolicy="no-referrer"
      @load="onLoad"
      @error="onError"
  /></span>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import {
  faviconUrl,
  issuerColor,
  issuerLetter,
  issuerSite,
} from "../../display";
import { iconStatus, rememberIcon, type IconStatus } from "../../siteIconCache";
import { useMenuStore } from "../../store/Menu";

const ICON_WAIT = 300;

const props = defineProps<{
  issuer: string;
  hash?: string;
  large?: boolean;
}>();

const menu = useMenuStore();
const loaded = ref(false);
const failed = ref(false);
const waiting = ref(false);
const status = ref<IconStatus>(null);
let timer: ReturnType<typeof setTimeout> | undefined;

const icon = computed(() =>
  menu.siteIcons && !menu.siteIconsOff.includes(props.hash ?? "")
    ? faviconUrl(issuerSite(props.issuer))
    : null,
);

const shown = computed(() => !failed.value && (loaded.value || waiting.value));

function reset() {
  clearTimeout(timer);
  status.value =
    icon.value && props.hash
      ? iconStatus(props.hash, issuerSite(props.issuer))
      : null;
  loaded.value = false;
  failed.value = false;
  waiting.value = status.value === "ok";
  if (waiting.value) {
    timer = setTimeout(() => {
      waiting.value = false;
    }, ICON_WAIT);
  }
}

function onLoad() {
  clearTimeout(timer);
  loaded.value = true;
  if (props.hash) {
    rememberIcon(props.hash, issuerSite(props.issuer), true);
  }
}

function onError() {
  clearTimeout(timer);
  failed.value = true;
  if (props.hash && navigator.onLine) {
    rememberIcon(props.hash, issuerSite(props.issuer), false);
  }
}

reset();
watch(icon, reset);
onBeforeUnmount(() => clearTimeout(timer));
</script>
