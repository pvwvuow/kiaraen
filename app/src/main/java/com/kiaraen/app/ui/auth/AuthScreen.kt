package com.kiaraen.app.ui.auth

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kiaraen.app.R
import kotlinx.coroutines.delay
import com.kiaraen.app.data.repository.NotConfiguredException
import com.kiaraen.app.data.sync.SyncWorker
import com.kiaraen.app.ui.common.LocalAppContainer
import com.kiaraen.app.ui.kiara.ArchPanel
import com.kiaraen.app.ui.kiara.BigAction
import com.kiaraen.app.ui.kiara.ClayBack
import com.kiaraen.app.ui.kiara.ClayIcon
import com.kiaraen.app.ui.kiara.KiaraLogotype
import com.kiaraen.app.ui.kiara.StageSheet
import com.kiaraen.app.ui.kiara.overlapUp
import com.kiaraen.app.ui.kiara.stageBackground
import com.kiaraen.app.ui.kiara.stageColumn
import com.kiaraen.app.ui.theme.Cream
import com.kiaraen.app.ui.theme.Danger
import com.kiaraen.app.ui.theme.Gold
import com.kiaraen.app.ui.theme.GoldDark
import com.kiaraen.app.ui.theme.GoldLight
import com.kiaraen.app.ui.theme.Ink
import com.kiaraen.app.ui.theme.Line
import com.kiaraen.app.ui.theme.Muted
import com.kiaraen.app.ui.theme.OnGold
import kotlinx.coroutines.launch

/** Auth modes — ورود / ثبت‌نام / فراموشی رمز / رمز تازه بعد از لینک بازیابی. */
private enum class AuthMode { LOGIN, SIGNUP, FORGOT, RESET }

/**
 * Kiara auth gate — from-scratch split poster (2026-12-26): mascot arch
 * on top, form sheet overlapping it, mode orbs, clay field icons.
 * ورود / ثبت‌نام / فراموشی رمز / رمز تازه + «ادامه بدون حساب».
 * Without Supabase keys everything except guest mode explains itself politely.
 *
 * [skipGuestRedirect] = opened on purpose from the «من» tab: a remembered
 * guest must SEE the form here instead of being bounced straight back.
 */
@Composable
fun AuthScreen(
    onAuthenticated: () -> Unit,
    skipGuestRedirect: Boolean = false,
) {
    val container = LocalAppContainer.current
    val scope = rememberCoroutineScope()
    val context = androidx.compose.ui.platform.LocalContext.current

    var mode by remember { mutableStateOf(AuthMode.LOGIN) }
    var checking by remember { mutableStateOf(true) }

    var name by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var confirmPassword by remember { mutableStateOf("") }
    var showPass by remember { mutableStateOf(false) }
    var terms by remember { mutableStateOf(false) }

    var busy by remember { mutableStateOf(false) }
    var googleBusy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var info by remember { mutableStateOf<String?>(null) }

    fun switchTo(next: AuthMode) {
        mode = next
        error = null
        info = null
        password = ""
        confirmPassword = ""
    }

    // A recovery link only signs the user in — it does not change the
    // password. Remember (with expiry) that this phone asked for recovery
    // so the returning session lands on RESET instead of entering the app
    // with the old password still active.
    val recoveryPrefs = remember {
        context.getSharedPreferences("kiara_recovery", android.content.Context.MODE_PRIVATE)
    }
    fun markRecoveryPending() {
        recoveryPrefs.edit()
            // 24h, not 60min: a link clicked after an hour can still be
            // accepted by Supabase, and the session then entered the app
            // with the old password, never forced to reset. Normal
            // sign-in paths clear this flag, so the longer window is safe.
            .putLong("until", System.currentTimeMillis() + 24 * 60 * 60 * 1000L)
            .apply()
    }
    fun clearRecoveryPending() {
        recoveryPrefs.edit().remove("until").apply()
    }
    fun recoveryPending(): Boolean {
        val until = recoveryPrefs.getLong("until", 0L)
        if (until <= System.currentTimeMillis()) {
            if (until != 0L) clearRecoveryPending()
            return false
        }
        return true
    }

    suspend fun enter() {
        runCatching { container.appPrefs.setGuestMode(false) }
        runCatching { SyncWorker.enqueueOneShot(context, pull = true) }
        onAuthenticated()
    }

    // Google OAuth returns via deeplink while this screen is showing:
    // as soon as supabase-kt stores the session, enter the app.
    LaunchedEffect(Unit) {
        try {
            container.authRepository.sessionChanges.collect { status ->
                if (status is io.github.jan.supabase.gotrue.SessionStatus.Authenticated) {
                    if (recoveryPending()) {
                        mode = AuthMode.RESET
                        checking = false
                    } else {
                        enter()
                    }
                }
            }
        } catch (c: kotlinx.coroutines.CancellationException) {
            throw c
        } catch (t: Throwable) {
            // no session listener (key-less build) — email/guest still work
        }
    }

    LaunchedEffect(Unit) {
        // A cold-start network/storage hiccup here must show the login form,
        // never kill the app (guests can always continue offline).
        val restored = runCatching { container.authRepository.restoreSession() }.getOrNull()
        val rememberedGuest = !skipGuestRedirect &&
            runCatching { container.appPrefs.isGuest() }.getOrDefault(false)
        when {
            restored != null && recoveryPending() -> {
                mode = AuthMode.RESET
                checking = false
            }
            restored != null -> enter()
            rememberedGuest -> onAuthenticated()      // remembered guest → straight in
            else -> checking = false
        }
    }

    fun fail(t: Throwable) {
        val msg = t.message.orEmpty()
        error = when {
            t is NotConfiguredException ->
                "اتصال به سرور هنوز تنظیم نشده؛ فعلاً با «ادامه بدون حساب» وارد شو"
            msg.contains("Invalid login credentials", true) ->
                "ایمیل یا رمز عبور اشتباه است"
            msg.contains("already registered", true) ->
                "این ایمیل قبلاً ثبت شده؛ وارد شو"
            msg.contains("Email not confirmed", true) ->
                "اول ایمیلت را تأیید کن"
            msg.contains("rate limit", true) ->
                "چند تلاش ناموفق؛ کمی بعد دوباره امتحان کن"
            msg.contains("Unable to resolve host", true) ||
                msg.contains("timeout", true) ||
                msg.contains("Failed to connect", true) ||
                t is java.io.IOException ->
                "اینترنت وصل نیست یا سرور در دسترس نیست؛ دوباره امتحان کن"
            else -> "خطا: $msg"
        }
    }

    fun submit() {
        busy = true; error = null; info = null
        scope.launch {
            try {
                when (mode) {
                    AuthMode.LOGIN -> {
                        clearRecoveryPending()
                        if (email.isBlank() || password.isBlank()) {
                            error = "ایمیل و رمز عبور رو بنویس"
                        } else {
                            container.authRepository.signIn(email.trim(), password)
                                .onSuccess { enter() }
                                .onFailure { fail(it) }
                        }
                    }
                    AuthMode.SIGNUP -> {
                        clearRecoveryPending()
                        when {
                            name.isBlank() -> error = "نامت رو بنویس"
                            email.isBlank() -> error = "ایمیلت رو بنویس"
                            password.length < 8 -> error = "رمز حداقل ۸ کاراکتر باشه"
                            !terms -> error = "قوانین رو بپذیر تا ادامه بدیم"
                            else -> container.authRepository
                                .signUp(email.trim(), password, name.trim())
                                .onSuccess {
                                    // "Confirm email" ON → account exists but has
                                    // no session yet: explain instead of entering
                                    // the app half-signed-in.
                                    val uid = runCatching {
                                        container.authRepository.currentUserId()
                                    }.getOrNull()
                                    if (uid != null) {
                                        enter()
                                    } else {
                                        password = ""
                                        switchTo(AuthMode.LOGIN)
                                        info = "حساب ساخته شد؛ لینک تأیید به ایمیلت رفت. بعد از تأیید همین‌جا وارد شو"
                                    }
                                }
                                .onFailure { fail(it) }
                        }
                    }
                    AuthMode.FORGOT -> {
                        val cleanEmail = email.trim()
                        if (!cleanEmail.contains("@") || !cleanEmail.contains(".")) {
                            error = "ایمیل معتبر نیست"
                        } else {
                            container.authRepository.resetPassword(cleanEmail)
                                .onSuccess {
                                    markRecoveryPending()
                                    // Neutral wording: never reveal whether
                                    // the account exists.
                                    info = "اگه حسابی با این ایمیل باشه، لینک بازیابی رفت توی صندوق ورودیت. لینک رو روی همین گوشی باز کن"
                                }
                                .onFailure { fail(it) }
                        }
                    }
                    AuthMode.RESET -> {
                        when {
                            password.length < 8 ->
                                error = "رمز تازه حداقل ۸ کاراکتر باشه"
                            password != confirmPassword ->
                                error = "تکرار رمز با رمز تازه یکی نیست"
                            else -> container.authRepository.updatePassword(password)
                                .onSuccess {
                                    clearRecoveryPending()
                                    password = ""
                                    confirmPassword = ""
                                    enter()
                                }
                                .onFailure { fail(it) }
                        }
                    }
                }
            } catch (c: kotlinx.coroutines.CancellationException) {
                throw c
            } catch (t: Throwable) {
                fail(t)
            } finally {
                busy = false
            }
        }
    }

    Box(
        modifier = Modifier.fillMaxSize().stageBackground(),
    ) {
        if (checking) {
            Column(
                Modifier.align(Alignment.Center),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                ClayIcon(R.drawable.clay_book, 60.dp)
                Spacer(Modifier.height(12.dp))
                CircularProgressIndicator(
                    modifier = Modifier.size(28.dp),
                    color = GoldDark,
                )
            }
            return@Box
        }

        Column(
            modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Column(Modifier.stageColumn().padding(horizontal = 18.dp)) {
                Spacer(Modifier.height(12.dp))
                // ── mascot poster arch ──
                ArchPanel {
                    Column(
                        Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 16.dp),
                    ) {
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            KiaraLogotype(size = 28.sp, color = OnGold)
                            Spacer(Modifier.weight(1f))
                            if (mode == AuthMode.FORGOT || mode == AuthMode.RESET) {
                                ClayBack(
                                    onBack = {
                                        if (mode == AuthMode.RESET) {
                                            // Cancelling recovery must not leave
                                            // a live recovery session behind.
                                            clearRecoveryPending()
                                            scope.launch {
                                                container.authRepository.signOut()
                                                switchTo(AuthMode.LOGIN)
                                            }
                                        } else {
                                            switchTo(AuthMode.LOGIN)
                                        }
                                    },
                                    size = 44.dp,
                                )
                            } else {
                                ClayIcon(R.drawable.clay_star, 32.dp)
                            }
                        }
                        Spacer(Modifier.height(6.dp))
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(
                                    when (mode) {
                                        AuthMode.LOGIN -> "خوش برگشتی!"
                                        AuthMode.SIGNUP -> "کیارات رو بساز"
                                        AuthMode.FORGOT -> "رمزت رو دوباره بگیر"
                                        AuthMode.RESET -> "یه رمز تازه بذار"
                                    },
                                    fontSize = 24.sp,
                                    lineHeight = 30.sp,
                                    fontWeight = FontWeight.Black,
                                    color = OnGold,
                                )
                                Spacer(Modifier.height(6.dp))
                                Text(
                                    when (mode) {
                                        AuthMode.LOGIN -> "ادامه یادگیری از همین‌جا"
                                        AuthMode.SIGNUP -> "یه شروع تازه برای کلمه‌های تازه"
                                        AuthMode.FORGOT -> "لینک بازیابی به ایمیلت ارسال می‌شه"
                                        AuthMode.RESET -> "لینک تأیید شد؛ حالا رمز تازه رو ذخیره کن"
                                    },
                                    fontSize = 12.5.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = OnGold.copy(alpha = 0.72f),
                                )
                            }
                            // Mohammad's exact supplied Kiara head (khead.png):
                            // unaltered, uncropped, only scaled.
                            Image(
                                painter = painterResource(R.drawable.khead),
                                contentDescription = "کیارا",
                                modifier = Modifier.height(88.dp),
                                contentScale = ContentScale.Fit,
                            )
                        }
                        Spacer(Modifier.height(24.dp))
                    }
                }

                // ── form sheet overlapping the poster ──
                StageSheet(Modifier.padding(horizontal = 4.dp).overlapUp(26.dp)) {
                    if (mode == AuthMode.LOGIN || mode == AuthMode.SIGNUP) {
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .background(GoldLight, CircleShape)
                                .padding(4.dp),
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            ModeOrb(
                                text = "ورود",
                                icon = R.drawable.clay_key,
                                selected = mode == AuthMode.LOGIN,
                                modifier = Modifier.weight(1f),
                            ) { switchTo(AuthMode.LOGIN) }
                            ModeOrb(
                                text = "ثبت‌نام",
                                icon = R.drawable.clay_pencil,
                                selected = mode == AuthMode.SIGNUP,
                                modifier = Modifier.weight(1f),
                            ) { switchTo(AuthMode.SIGNUP) }
                        }
                        Spacer(Modifier.height(16.dp))
                    }

                    val fieldColors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = Gold,
                        unfocusedBorderColor = Line,
                        cursorColor = GoldDark,
                        focusedLabelColor = GoldDark,
                        focusedContainerColor = Cream,
                        unfocusedContainerColor = Cream,
                        focusedTextColor = Ink,
                        unfocusedTextColor = Ink,
                    )

                    if (mode == AuthMode.SIGNUP) {
                        OutlinedTextField(
                            value = name, onValueChange = { name = it },
                            label = { Text("نام") },
                            placeholder = { Text("نامت رو بنویس", color = Muted) },
                            leadingIcon = { ClayIcon(R.drawable.clay_profile, 24.dp) },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(
                                capitalization = KeyboardCapitalization.Words,
                                imeAction = ImeAction.Next,
                            ),
                            colors = fieldColors,
                            shape = RoundedCornerShape(16.dp),
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Spacer(Modifier.height(12.dp))
                    }

                    if (mode != AuthMode.RESET) {
                    OutlinedTextField(
                        value = email, onValueChange = { email = it },
                        label = { Text("ایمیل") },
                        placeholder = { Text("you@example.com", color = Muted) },
                        leadingIcon = { ClayIcon(R.drawable.clay_mail, 24.dp) },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Email, imeAction = ImeAction.Next,
                        ),
                        colors = fieldColors,
                        shape = RoundedCornerShape(16.dp),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Spacer(Modifier.height(12.dp))
                    }

                    if (mode != AuthMode.FORGOT) {
                        OutlinedTextField(
                            value = password, onValueChange = { password = it },
                            label = { Text(if (mode == AuthMode.RESET) "رمز تازه" else "رمز عبور") },
                            placeholder = { Text("••••••••", color = Muted) },
                            leadingIcon = { ClayIcon(R.drawable.clay_lock, 24.dp) },
                            singleLine = true,
                            visualTransformation =
                                if (showPass) VisualTransformation.None else PasswordVisualTransformation(),
                            trailingIcon = {
                                Box(
                                    Modifier
                                        .size(44.dp)
                                        .clickable(role = Role.Button) { showPass = !showPass }
                                        .semantics {
                                            contentDescription =
                                                if (showPass) "پنهان کردن رمز" else "نمایش رمز"
                                        },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    ClayIcon(R.drawable.clay_eye, 24.dp)
                                }
                            },
                            keyboardOptions = KeyboardOptions(
                                keyboardType = KeyboardType.Password, imeAction = ImeAction.Done,
                            ),
                            colors = fieldColors,
                            shape = RoundedCornerShape(16.dp),
                            modifier = Modifier.fillMaxWidth(),
                        )
                        if (mode == AuthMode.SIGNUP || mode == AuthMode.RESET) {
                            Text(
                                "حداقل ۸ کاراکتر",
                                fontSize = 12.sp,
                                color = Muted,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(top = 6.dp, start = 6.dp),
                            )
                        }
                        Spacer(Modifier.height(10.dp))
                    }

                    if (mode == AuthMode.RESET) {
                        OutlinedTextField(
                            value = confirmPassword,
                            onValueChange = { confirmPassword = it },
                            label = { Text("تکرار رمز تازه") },
                            placeholder = { Text("••••••••", color = Muted) },
                            leadingIcon = { ClayIcon(R.drawable.clay_lock, 24.dp) },
                            singleLine = true,
                            visualTransformation =
                                if (showPass) VisualTransformation.None else PasswordVisualTransformation(),
                            keyboardOptions = KeyboardOptions(
                                keyboardType = KeyboardType.Password, imeAction = ImeAction.Done,
                            ),
                            colors = fieldColors,
                            shape = RoundedCornerShape(16.dp),
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Spacer(Modifier.height(10.dp))
                    }

                    if (mode == AuthMode.LOGIN) {
                        Text(
                            "رمزت رو فراموش کردی؟",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = GoldDark,
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable(role = Role.Button) { switchTo(AuthMode.FORGOT) }
                                .padding(vertical = 10.dp),
                        )
                    }

                    if (mode == AuthMode.SIGNUP) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier
                                .fillMaxWidth()
                                .toggleable(value = terms, role = Role.Checkbox) { terms = it }
                                .padding(vertical = 8.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(24.dp)
                                    .background(
                                        if (terms) Gold else Cream,
                                        RoundedCornerShape(8.dp),
                                    )
                                    .border(
                                        1.5.dp,
                                        if (terms) GoldDark else Line,
                                        RoundedCornerShape(8.dp),
                                    ),
                                contentAlignment = Alignment.Center,
                            ) {
                                if (terms) ClayIcon(R.drawable.clay_check, 18.dp)
                            }
                            Spacer(Modifier.width(9.dp))
                            Text(
                                "قوانین استفاده و حریم خصوصی را می‌پذیرم",
                                fontSize = 12.5.sp,
                                color = Ink,
                            )
                        }
                    }

                    error?.let {
                        Spacer(Modifier.height(12.dp))
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .background(Danger.copy(alpha = 0.09f), RoundedCornerShape(14.dp))
                                .padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            ClayIcon(R.drawable.clay_warning, 24.dp)
                            Spacer(Modifier.width(10.dp))
                            Text(it, color = Danger, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                    info?.let {
                        Spacer(Modifier.height(12.dp))
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .background(GoldLight, RoundedCornerShape(14.dp))
                                .padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            ClayIcon(R.drawable.clay_check, 24.dp)
                            Spacer(Modifier.width(10.dp))
                            Text(
                                it,
                                color = GoldDark,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.ExtraBold,
                            )
                        }
                    }
                    Spacer(Modifier.height(16.dp))

                    if (busy) {
                        Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                            CircularProgressIndicator(color = GoldDark)
                        }
                    } else {
                        BigAction(
                            text = when (mode) {
                                AuthMode.LOGIN -> "ورود"
                                AuthMode.SIGNUP -> "ساخت حساب"
                                AuthMode.FORGOT -> "ارسال لینک بازیابی"
                                AuthMode.RESET -> "ذخیره رمز تازه"
                            },
                            onClick = { submit() },
                            icon = when (mode) {
                                AuthMode.LOGIN -> R.drawable.clay_key
                                AuthMode.SIGNUP -> R.drawable.clay_rocket
                                AuthMode.FORGOT -> R.drawable.clay_mail
                                AuthMode.RESET -> R.drawable.clay_lock
                            },
                            modifier = Modifier.fillMaxWidth(),
                        )

                        if (mode == AuthMode.LOGIN || mode == AuthMode.SIGNUP) {
                            Spacer(Modifier.height(14.dp))
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                HorizontalDivider(Modifier.weight(1f), color = Line)
                                Text(
                                    "یا",
                                    fontSize = 13.sp,
                                    color = Muted,
                                    modifier = Modifier.padding(horizontal = 14.dp),
                                )
                                HorizontalDivider(Modifier.weight(1f), color = Line)
                            }
                            Spacer(Modifier.height(14.dp))
                            BigAction(
                                text = if (mode == AuthMode.LOGIN) "ورود با گوگل" else "ثبت‌نام با گوگل",
                                enabled = !googleBusy,
                                onClick = {
                                    if (googleBusy) return@BigAction
                                    googleBusy = true
                                    clearRecoveryPending()
                                    error = null; info = null
                                    scope.launch {
                                        container.authRepository.signInWithGoogle()
                                            .onFailure { googleBusy = false; fail(it) }
                                            .onSuccess {
                                                // browser opened; if the user cancels
                                                // it, the button must work again
                                                delay(3000); googleBusy = false
                                            }
                                        // success = browser opened; the session arrives
                                        // via the kiaraen://auth deeplink (listener above)
                                    }
                                },
                                icon = R.drawable.clay_globe,
                                filled = false,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Spacer(Modifier.height(14.dp))

                            if (mode == AuthMode.LOGIN) {
                                Row(
                                    Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.Center,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text("حساب نداری؟ ", fontSize = 13.5.sp, color = Muted)
                                    Text(
                                        "ثبت‌نام کن",
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.ExtraBold,
                                        color = GoldDark,
                                        textDecoration = TextDecoration.Underline,
                                        modifier = Modifier
                                            .clickable(role = Role.Button) { switchTo(AuthMode.SIGNUP) }
                                            .padding(horizontal = 4.dp, vertical = 6.dp),
                                    )
                                }
                                Spacer(Modifier.height(4.dp))
                                Text(
                                    "ادامه بدون حساب",
                                    fontSize = 13.5.sp,
                                    fontWeight = FontWeight.ExtraBold,
                                    color = Ink,
                                    textDecoration = TextDecoration.Underline,
                                    textAlign = TextAlign.Center,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable(role = Role.Button) {
                                            scope.launch {
                                                runCatching { container.appPrefs.setGuestMode(true) }
                                                onAuthenticated()
                                            }
                                        }
                                        .padding(vertical = 12.dp, horizontal = 10.dp),
                                )
                            } else {
                                Row(
                                    Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.Center,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text("قبلاً حساب ساختی؟ ", fontSize = 13.5.sp, color = Muted)
                                    Text(
                                        "وارد شو",
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.ExtraBold,
                                        color = GoldDark,
                                        textDecoration = TextDecoration.Underline,
                                        modifier = Modifier
                                            .clickable(role = Role.Button) { switchTo(AuthMode.LOGIN) }
                                            .padding(horizontal = 4.dp, vertical = 6.dp),
                                    )
                                }
                                Spacer(Modifier.height(4.dp))
                                Text(
                                    "ادامه بدون حساب",
                                    fontSize = 13.5.sp,
                                    fontWeight = FontWeight.ExtraBold,
                                    color = Ink,
                                    textDecoration = TextDecoration.Underline,
                                    textAlign = TextAlign.Center,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable(role = Role.Button) {
                                            scope.launch {
                                                runCatching { container.appPrefs.setGuestMode(true) }
                                                onAuthenticated()
                                            }
                                        }
                                        .padding(vertical = 12.dp, horizontal = 10.dp),
                                )
                            }
                        }
                    }
                }
                Spacer(Modifier.height(24.dp))
            }
        }
    }
}

/** Login/signup mode orb in the sheet's segmented track. */
@Composable
private fun ModeOrb(
    text: String,
    icon: Int,
    selected: Boolean,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Row(
        modifier
            .height(44.dp)
            .clip(CircleShape)
            .background(if (selected) Gold else Cream, CircleShape)
            .selectable(selected = selected, role = Role.Tab) { onClick() }
            .padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        ClayIcon(icon, 24.dp)
        Spacer(Modifier.width(8.dp))
        Text(
            text,
            fontSize = 14.sp,
            fontWeight = FontWeight.Black,
            color = if (selected) OnGold else Muted,
        )
    }
}
