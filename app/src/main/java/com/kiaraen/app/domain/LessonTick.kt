package com.kiaraen.app.domain

/** Canonical bot lesson id (b1u01..b6u30), stored as the pack category key. */
fun isLessonId(value: String): Boolean =
    Regex("b[1-6]u(0[1-9]|[12][0-9]|30)").matches(value)

fun lessonQuizRef(lessonId: String): String = "lesson:$lessonId"

fun lessonIdOfQuizRef(ref: String): String? =
    ref.removePrefix("lesson:").takeIf { ref.startsWith("lesson:") && isLessonId(it) }

/** Web/bot tick rule: read-all first, any standing mistake blocks, then test. */
fun lessonTickMark(
    totalWords: Int,
    readWords: Int,
    mistakeWords: Int,
    passed: Boolean,
    failed: Boolean,
): String = when {
    totalWords <= 0 || readWords < totalWords -> ""
    mistakeWords > 0 -> "❌"
    passed -> "✅⭐"
    failed -> "❌"
    else -> "📝"
}

fun lessonTestPassed(score: Int, total: Int): Boolean =
    total == 10 && score >= 7

fun mistakesTestPassed(score: Int, total: Int): Boolean =
    total > 0 && score * 10 >= total * 7
