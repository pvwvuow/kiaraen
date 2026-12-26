package com.kiaraen.app.data.local

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Transaction
import kotlinx.coroutines.flow.Flow

@Dao
interface ContentDao {

    // ── pack installation (atomic replace) ──────────────────────────────────
    @Transaction
    suspend fun installPack(
        levels: List<LevelEntity>,
        categories: List<CategoryEntity>,
        words: List<WordEntity>,
        collections: List<CollectionEntity>,
        links: List<CollectionWordEntity>,
        meta: ContentMetaEntity,
    ) {
        clearContent()
        insertLevels(levels)
        insertCategories(categories)
        insertWords(words)
        insertCollections(collections)
        insertLinks(links)
        insertMeta(meta)
    }

    @Query("DELETE FROM levels")
    suspend fun clearLevels()

    @Query("DELETE FROM categories")
    suspend fun clearCategories()

    @Query("DELETE FROM words")
    suspend fun clearWords()

    @Query("DELETE FROM collections")
    suspend fun clearCollections()

    @Query("DELETE FROM collection_words")
    suspend fun clearLinks()

    @Query("DELETE FROM content_meta")
    suspend fun clearMeta()

    @Transaction
    suspend fun clearContent() {
        clearLinks(); clearWords(); clearCategories(); clearCollections(); clearLevels(); clearMeta()
    }

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertLevels(items: List<LevelEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertCategories(items: List<CategoryEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertWords(items: List<WordEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertCollections(items: List<CollectionEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertLinks(items: List<CollectionWordEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertMeta(meta: ContentMetaEntity)

    /* ── unified curriculum (pack v2): progress remap by lemma ──
       Word ids are pack indexes, so a new pack renumbers every word.
       Installing without remapping would silently attach progress to the
       wrong words. remap maps old wordId -> new wordId for the same
       normalized lemma (built by ContentRepository); rows whose word is
       gone from the new pack are dropped rather than misattached, and
       duplicate lemmas (old noun+verb entries -> one book lemma) merge
       keeping the strongest progress. */
    @Query("SELECT * FROM words ORDER BY id")
    suspend fun allWordsOnce(): List<WordEntity>

    @Query("SELECT * FROM word_progress")
    suspend fun allProgressRows(): List<WordProgressEntity>

    @Query("SELECT * FROM word_mistakes")
    suspend fun allMistakeRows(): List<WordMistakeEntity>

    @Query("SELECT * FROM word_bookmarks")
    suspend fun allBookmarkRows(): List<WordBookmarkEntity>

    @Query("SELECT * FROM review_log")
    suspend fun allReviewLogRows(): List<ReviewLogEntity>

    @Query("DELETE FROM word_progress")
    suspend fun clearProgressRows()

    @Query("DELETE FROM word_mistakes")
    suspend fun clearMistakeRows()

    @Query("DELETE FROM word_bookmarks")
    suspend fun clearBookmarkRows()

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertProgressRows(items: List<WordProgressEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertMistakeRows(items: List<WordMistakeEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertBookmarkRows(items: List<WordBookmarkEntity>)

    @Query("UPDATE review_log SET wordId = :wordId WHERE id = :id")
    suspend fun remapReviewLog(id: Long, wordId: Long)

    @Query("DELETE FROM review_log WHERE id = :id")
    suspend fun deleteReviewLog(id: Long)

    @Transaction
    suspend fun installPackRemapping(
        levels: List<LevelEntity>,
        categories: List<CategoryEntity>,
        words: List<WordEntity>,
        collections: List<CollectionEntity>,
        links: List<CollectionWordEntity>,
        meta: ContentMetaEntity,
        remap: Map<Long, Long>,
    ) {
        if (remap.isEmpty()) {
            installPack(levels, categories, words, collections, links, meta)
            return
        }
        val rank = mapOf("new" to 0, "learning" to 1, "review" to 2, "mastered" to 3)
        val progress = allProgressRows()
            .mapNotNull { row -> remap[row.wordId]?.let { row.copy(wordId = it) } }
            .groupBy { it.userId to it.wordId }
            .values.map { rows ->
                val best = rows.maxWithOrNull(
                    compareBy({ rank[it.status] ?: 0 }, { it.familiarity }, { it.intervalDays }),
                )!!
                best.copy(
                    correctCount = rows.sumOf { it.correctCount },
                    wrongCount = rows.sumOf { it.wrongCount },
                    learnedAt = rows.mapNotNull { it.learnedAt }.minOrNull(),
                    pendingSync = rows.any { it.pendingSync },
                )
            }
        val mistakes = allMistakeRows()
            .mapNotNull { row -> remap[row.wordId]?.let { row.copy(wordId = it) } }
            .groupBy { it.userId to it.wordId }
            .values.map { rows ->
                rows.first().copy(
                    wrongCount = rows.sumOf { it.wrongCount },
                    firstWrongAt = rows.minOf { it.firstWrongAt },
                    lastWrongAt = rows.maxOf { it.lastWrongAt },
                )
            }
        val bookmarks = allBookmarkRows()
            .mapNotNull { row -> remap[row.wordId]?.let { row.copy(wordId = it) } }
            .groupBy { it.userId to it.wordId }
            .values.map { rows -> rows.minByOrNull { it.createdAt }!! }
        val logs = allReviewLogRows()
        installPack(levels, categories, words, collections, links, meta)
        clearProgressRows(); insertProgressRows(progress)
        clearMistakeRows(); insertMistakeRows(mistakes)
        clearBookmarkRows(); insertBookmarkRows(bookmarks)
        logs.forEach { log ->
            val mapped = remap[log.wordId]
            if (mapped == null) deleteReviewLog(log.id) else remapReviewLog(log.id, mapped)
        }
    }

    @Query("SELECT version FROM content_meta WHERE id = 1")
    suspend fun contentVersion(): Int?

    @Query("SELECT COUNT(*) FROM words")
    suspend fun wordCount(): Int

    // ── queries used by the UI ───────────────────────────────────────────────
    @Query("SELECT * FROM levels ORDER BY sort")
    fun levels(): Flow<List<LevelEntity>>

    @Query("SELECT * FROM categories WHERE levelId = :levelId ORDER BY sort")
    fun categoriesOf(levelId: String): Flow<List<CategoryEntity>>

    @Query("SELECT * FROM words WHERE categoryId = :categoryId ORDER BY id")
    fun wordsOf(categoryId: Long): Flow<List<WordEntity>>

    @Query("SELECT * FROM words WHERE categoryId = :categoryId ORDER BY id LIMIT 300")
    suspend fun wordsOfCategoryOnce(categoryId: Long): List<WordEntity>

    @Query("SELECT * FROM words WHERE levelId = :levelId ORDER BY id LIMIT 300")
    suspend fun wordsOfLevelOnce(levelId: String): List<WordEntity>

    @Query("SELECT COUNT(*) FROM words WHERE levelId = :levelId")
    fun wordCountOf(levelId: String): Flow<Int>

    @Query("SELECT COUNT(*) FROM words WHERE categoryId = :categoryId")
    fun wordCountOfCategory(categoryId: Long): Flow<Int>

    /** Keep [ids] small (≤ 500): SQLite on Android 8-10 allows only 999 variables. */
    @Query("SELECT * FROM words WHERE id IN (:ids)")
    suspend fun wordsByIds(ids: List<Long>): List<WordEntity>

    /** Collection words via JOIN — no variable-count limit, whatever the size. */
    @Query(
        "SELECT words.* FROM words " +
            "INNER JOIN collection_words ON collection_words.wordId = words.id " +
            "WHERE collection_words.collectionId = :collectionId ORDER BY words.id",
    )
    suspend fun wordsOfCollectionOnce(collectionId: Long): List<WordEntity>

    /** Random drill pool (review fallback when nothing is due yet). */
    @Query("SELECT * FROM words WHERE meaningFa IS NOT NULL AND meaningFa != '' ORDER BY RANDOM() LIMIT :limit")
    suspend fun randomWords(limit: Int): List<WordEntity>

    @Query("SELECT * FROM words WHERE word LIKE :query || '%' ORDER BY word LIMIT 50")
    fun searchWords(query: String): Flow<List<WordEntity>>

    @Query("SELECT * FROM collections ORDER BY sort")
    fun collections(): Flow<List<CollectionEntity>>

    @Query("SELECT COUNT(*) FROM collection_words WHERE collectionId = :collectionId")
    fun collectionSize(collectionId: Long): Flow<Int>

    /** Words of a collection the user already knows (review/mastered) — home folder card. */
    @Query(
        "SELECT COUNT(*) FROM collection_words cw " +
            "JOIN word_progress wp ON wp.wordId = cw.wordId " +
            "AND wp.userId = :userId AND wp.status IN ('review','mastered') " +
            "WHERE cw.collectionId = :collectionId",
    )
    fun learnedInCollection(collectionId: Long, userId: String): Flow<Int>

    @Query("SELECT wordId FROM collection_words WHERE collectionId = :collectionId")
    suspend fun wordIdsOfCollection(collectionId: Long): List<Long>

    @Query("SELECT c.id FROM collections c WHERE c.slug = :slug")
    suspend fun collectionIdBySlug(slug: String): Long?

    @Query("SELECT categoryId FROM words WHERE id = :wordId")
    suspend fun categoryIdOfWord(wordId: Long): Long?

    @Query("SELECT * FROM categories WHERE id = :id")
    suspend fun categoryById(id: Long): CategoryEntity?
}
