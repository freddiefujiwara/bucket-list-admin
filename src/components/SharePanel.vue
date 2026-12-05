<template>
  <section class="table-wrap share-panel">
    <h2 class="section-title">一時アクセスリンク</h2>
    <p class="share-note">
      1か月間有効です。リンクを持つ人はログインなしで読み書きできます。再発行すると以前のリンクは無効になります。
    </p>
    <div v-show="issued" class="share-issued">
      <input ref="shareCopyInput" class="share-url" type="text" readonly aria-label="一時アクセスURL" :value="shareUrl" />
      <button type="button" class="theme-toggle share-copy" :disabled="busy" @click="copyShareUrl">
        {{ copied ? 'コピーしました' : 'URLをコピー' }}
      </button>
      <p class="share-meta">
        有効期限: {{ expiryLabel }}（{{ remainingLabel }}）
      </p>
    </div>
    <p v-if="message" class="share-message" role="status">{{ message }}</p>
    <div class="share-actions">
      <button type="button" class="theme-toggle share-issue" :disabled="busy" @click="issue">
        {{ issued ? '新しいURLを発行し直す' : '1か月間有効なURLを発行' }}
      </button>
      <button
        v-if="issued"
        type="button"
        class="theme-toggle share-revoke"
        :disabled="busy"
        @click="revoke"
      >
        今すぐ無効化する
      </button>
    </div>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useTimedFlag } from '../composables/useTimedFlag';
import { issueShare, revokeShare } from '../services/api';
import { runAction } from '../utils/runAction';
import {
  buildShareUrl,
  formatShareExpiry,
  formatShareRemaining,
  shareSecondsLeft
} from '../utils/share';

const props = defineProps({
  sessionToken: {
    type: String,
    required: true
  }
});

const issued = ref(null);
const message = ref('');
const busy = ref(false);
const { flag: copied, flash: flashCopied } = useTimedFlag();

const shareUrl = computed(() =>
  issued.value
    ? buildShareUrl(
        `${window.location.origin}${window.location.pathname}`,
        issued.value.token
      )
    : ''
);

const remainingLabel = computed(() =>
  issued.value
    ? formatShareRemaining(shareSecondsLeft(issued.value.expiresAt, Date.now()))
    : ''
);

const expiryLabel = computed(() =>
  issued.value ? formatShareExpiry(issued.value.expiresAt) : ''
);

const issue = async () => {
  await runAction(
    busy,
    message,
    async () => {
      const result = await issueShare(props.sessionToken);
      issued.value = { token: result.share_token, expiresAt: result.expires_at };
    },
    'リンクの発行に失敗しました。'
  );
};

const revoke = async () => {
  await runAction(
    busy,
    message,
    async () => {
      await revokeShare(props.sessionToken);
      issued.value = null;
      message.value = 'リンクを取り消しました。';
    },
    'リンクの取り消しに失敗しました。'
  );
};

const shareCopyInput = ref(null);
const copyShareUrl = async () => {
  const url = shareUrl.value;
  if (!url || busy.value) return;
  let success = false;
  try {
    await navigator.clipboard.writeText(url);
    success = true;
  } catch {
    shareCopyInput.value?.focus();
    shareCopyInput.value?.select();
    try { success = !!shareCopyInput.value && document.execCommand('copy') === true; } catch { /* manual copy */ }
  }
  if (shareUrl.value !== url) return;
  message.value = success ? '' : 'コピーできませんでした。URLを長押ししてコピーしてください。';
  if (success) flashCopied();
};
</script>

<style scoped>
.share-panel h2 {
  font-size: 1.05rem;
}

.share-note {
  margin: 0 0 14px;
  color: var(--muted);
  font-size: 0.9rem;
}

.share-issued {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  margin-bottom: 12px;
}

.share-url {
  flex: 1;
  min-width: 240px;
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 9px 12px;
  font: inherit;
  font-size: 0.85rem;
  color: var(--text);
  background: var(--surface);
}

.share-url:focus {
  outline: none;
  border-color: var(--primary);
}

.share-meta {
  flex-basis: 100%;
  margin: 0;
  color: var(--muted);
  font-size: 0.85rem;
}

.share-message {
  margin: 0 0 12px;
  color: var(--primary);
  font-size: 0.9rem;
  font-weight: 600;
}

.share-actions {
  display: flex;
  gap: 10px;
}

</style>
