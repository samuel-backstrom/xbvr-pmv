package org.xbvr.quest

import com.meta.spatial.castinputforward.CastInputForwardFeature
import com.meta.spatial.core.SpatialFeature

internal fun QuestActivity.developmentFeatures(): List<SpatialFeature> =
    listOf(CastInputForwardFeature(this))
