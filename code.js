// Content Swapper Plugin - Refactored Modular Version
figma.showUI(__html__, { width: 420, height: 600 });

// Load saved datasets on plugin startup
setTimeout(() => {
  loadSavedDatasets();
}, 100);

// ============================================================================
// GLOBAL VARIABLES - For legacy function compatibility
// ============================================================================

// Global variables for legacy function compatibility
var cacheManager;
var textNodeManager;
var dataProcessor;

// ============================================================================
// MODULE INCLUDES - Load our modular components
// ============================================================================

// In a Figma plugin environment, we include the classes directly
// These would normally be imported in a module system

// CacheManager.js - Performance caching utilities
class CacheManager {
  constructor() {
    this.textNodeCache = new Map();
    this.flattenedDataCache = new Map();
    this.containerCache = new Map();
    this.visibilityCache = new Map();
  }

  cacheTextNodes(nodeId, textNodes) {
    this.textNodeCache.set(nodeId, textNodes);
  }

  getCachedTextNodes(nodeId) {
    return this.textNodeCache.get(nodeId);
  }

  cacheFlattened(dataHash, flattenedData) {
    this.flattenedDataCache.set(dataHash, flattenedData);
  }

  getCachedFlattened(dataHash) {
    return this.flattenedDataCache.get(dataHash);
  }

  cacheVisibility(nodeId, isVisible) {
    this.visibilityCache.set(nodeId, isVisible);
  }

  getCachedVisibility(nodeId) {
    return this.visibilityCache.get(nodeId);
  }

  generateDataHash(data) {
    return JSON.stringify(data);
  }

  clear() {
    this.textNodeCache.clear();
    this.flattenedDataCache.clear();
    this.containerCache.clear();
    this.visibilityCache.clear();
  }
}

// LayerUtils.js - Layer name parsing and data manipulation utilities
class LayerUtils {
  static extractKeyFromLayerName(layerName) {
    const match = layerName.match(/^\{\{([^}]+)\}\}$/);
    return match ? match[1] : null;
  }

  static hasValidLayerFormat(layerName) {
    return /^\{\{[^}]+\}\}$/.test(layerName);
  }

  static flattenObject(obj, prefix = '', result = {}) {
    for (const key in obj) {
      if (obj.hasOwnProperty(key)) {
        const newKey = prefix ? `${prefix}.${key}` : key;
        const value = obj[key];
        
        if (Array.isArray(value)) {
          value.forEach((item, index) => {
            if (typeof item === 'object' && item !== null) {
              LayerUtils.flattenObject(item, `${newKey}[${index}]`, result);
            } else {
              result[`${newKey}[${index}]`] = item;
            }
          });
        } else if (typeof value === 'object' && value !== null) {
          LayerUtils.flattenObject(value, newKey, result);
        } else {
          result[newKey] = value;
        }
      }
    }
    return result;
  }

  static getValueByPath(obj, path) {
    const parts = path.split(/[\.\[\]]+/).filter(Boolean);
    let current = obj;
    
    for (const part of parts) {
      if (current === null || current === undefined) {
        return '';
      }
      
      if (/^\d+$/.test(part)) {
        const index = parseInt(part);
        if (Array.isArray(current) && index < current.length) {
          current = current[index];
        } else {
          return '';
        }
      } else {
        current = current[part];
      }
    }
    
    return current !== null && current !== undefined ? String(current) : '';
  }

  static isSelectionGroupedOrFramed(selection) {
    if (!selection || selection.length === 0) return false;
    return selection.every(node => node.type === 'FRAME' || node.type === 'GROUP' || node.type === 'INSTANCE');
  }

  static sortMatchingKeys(matchingKeys) {
    return matchingKeys.sort((a, b) => {
      const aMatch = a.match(/\.(\d+)\./);
      const bMatch = b.match(/\.(\d+)\./);
      if (aMatch && bMatch) {
        return parseInt(aMatch[1]) - parseInt(bMatch[1]);
      }
      return a.localeCompare(b);
    });
  }

  // Enhanced selection validation including instances
  static isSelectionValidForProcessing(selection) {
    if (!selection || selection.length === 0) return false;
    
    return selection.every(node => 
      node.type === 'FRAME' || 
      node.type === 'GROUP' || 
      node.type === 'INSTANCE'
    );
  }
}

// TextNodeManager.js - Text node collection and caching
class TextNodeManager {
  constructor(cacheManager) {
    this.cache = cacheManager;
  }

  isNodeVisible(node) {
    const cachedResult = this.cache.getCachedVisibility(node.id);
    if (cachedResult !== undefined) {
      return cachedResult;
    }

    let currentNode = node;
    while (currentNode && currentNode.type !== 'PAGE') {
      if (!currentNode.visible) {
        this.cache.cacheVisibility(node.id, false);
        return false;
      }
      currentNode = currentNode.parent;
    }

    this.cache.cacheVisibility(node.id, true);
    return true;
  }

  findAllTextNodes(node) {
    const cachedNodes = this.cache.getCachedTextNodes(node.id);
    if (cachedNodes) {
      return cachedNodes;
    }

    const textNodes = [];
    
    if (node.type === 'TEXT') {
      if (this.isNodeVisible(node)) {
        textNodes.push(node);
      }
    } else if ('children' in node) {
      for (const child of node.children) {
        textNodes.push(...this.findAllTextNodes(child));
      }
    }
    
    this.cache.cacheTextNodes(node.id, textNodes);
    return textNodes;
  }

  findDirectTextNodes(node) {
    const textNodes = [];
    
    if (node.type === 'TEXT') {
      if (this.isNodeVisible(node)) {
        textNodes.push(node);
      }
    } else if ('children' in node) {
      for (const child of node.children) {
        if (child.type === 'TEXT' && this.isNodeVisible(child)) {
          textNodes.push(child);
        }
      }
    }
    
    return textNodes;
  }

  findTextNodesFromSelection(selection) {
    let allTextNodes = [];
    for (const selectedNode of selection) {
      allTextNodes.push(...this.findAllTextNodes(selectedNode));
    }
    return allTextNodes;
  }

  groupTextNodesByField(textNodes, extractKeyFromLayerName, hasValidLayerFormat) {
    const fieldGroups = new Map();
    
    textNodes.forEach(textNode => {
      if (!hasValidLayerFormat(textNode.name)) return;
      
      const fieldName = extractKeyFromLayerName(textNode.name);
      if (!fieldName) return;
      
      if (!fieldGroups.has(fieldName)) {
        fieldGroups.set(fieldName, []);
      }
      fieldGroups.get(fieldName).push(textNode);
    });

    return fieldGroups;
  }

  async batchLoadFonts(textNodes) {
    console.log(`🎨 Analyzing ${textNodes.length} text nodes for font loading...`);
    
    const uniqueFonts = new Set();
    const fontPromises = [];

    for (var i = 0; i < textNodes.length; i++) {
      var textNode = textNodes[i];
      if (textNode.fontName) {
        var fontKey = textNode.fontName.family + '-' + textNode.fontName.style;
        
        // Check if this text node is within a component instance
        var parentInstance = this.findParentInstance(textNode);
        if (parentInstance) {
          console.log(`   Node ${i}: ${textNode.name} in instance ${parentInstance.name} uses font ${fontKey}`);
        } else {
          console.log(`   Node ${i}: ${textNode.name} uses font ${fontKey}`);
        }
        
        if (!uniqueFonts.has(fontKey)) {
          uniqueFonts.add(fontKey);
          fontPromises.push(this.loadFontSafely(textNode.fontName));
        }
      } else {
        console.log(`   Node ${i}: ${textNode.name} has no font information`);
      }
    }

    console.log(`🎨 Found ${uniqueFonts.size} unique fonts to load: ${Array.from(uniqueFonts).join(', ')}`);

    try {
      await Promise.all(fontPromises);
      console.log(`✅ Successfully completed font loading for ${uniqueFonts.size} fonts`);
    } catch (error) {
      console.log('❌ Font loading error:', error);
    }
  }

  async loadFontSafely(fontName) {
    try {
      // First try to load the font as-is
      await figma.loadFontAsync(fontName);
      console.log(`Loaded font: ${fontName.family} ${fontName.style}`);
    } catch (error) {
      console.log(`Failed to load font ${fontName.family} ${fontName.style}:`, error.message);
      
      // Try to load a fallback font
      try {
        await figma.loadFontAsync({ family: "Roboto", style: "Regular" });
        console.log(`Loaded fallback font: Roboto Regular`);
      } catch (fallbackError) {
        console.log(`Failed to load fallback font:`, fallbackError.message);
      }
    }
  }

  // Helper method to find parent component instance
  findParentInstance(textNode) {
    var current = textNode.parent;
    while (current && current.type !== 'PAGE') {
      if (current.type === 'INSTANCE') {
        return current;
      }
      current = current.parent;
    }
    return null;
  }

  // New method to detect missing fonts in component instances
  detectMissingFonts(textNodes) {
    var missingFontNodes = [];
    
    for (var i = 0; i < textNodes.length; i++) {
      var textNode = textNodes[i];
      // Check if text node is within a component instance
      var parentInstance = this.findParentInstance(textNode);
      if (parentInstance) {
        // Check for missing font property (specific to component instances)
        if (textNode.hasMissingFont === true) {
          missingFontNodes.push({
            node: textNode,
            instance: parentInstance,
            fontName: textNode.fontName
          });
        }
      }
    }
    
    return missingFontNodes;
  }
}

// DataProcessor.js - Core data processing logic (extracted from applySingleRecord)
class DataProcessor {
  constructor(textNodeManager, cacheManager) {
    this.textNodeManager = textNodeManager;
    this.cache = cacheManager;
  }

  async processSelection(selection, data) {
    if (selection.length === 0) {
      return { processedCount: 0, errorCount: 0, missingKeys: new Set() };
    }

    const allTextNodes = this.textNodeManager.findTextNodesFromSelection(selection);

    if (allTextNodes.length === 0) {
      return { processedCount: 0, errorCount: 0, missingKeys: new Set() };
    }

    // Check for component instance issues before processing
    const missingFontNodes = this.textNodeManager.detectMissingFonts(allTextNodes);
    if (missingFontNodes.length > 0) {
      console.log(`⚠️  Found ${missingFontNodes.length} text nodes with missing fonts in component instances`);
      // Log details but continue processing with fallback fonts
      for (var i = 0; i < missingFontNodes.length; i++) {
        var missingNode = missingFontNodes[i];
        console.log(`   - ${missingNode.node.name} in instance ${missingNode.instance.name}`);
      }
    }

    const personData = data[0];
    const dataHash = this.cache.generateDataHash(personData);
    
    let flattenedData = this.cache.getCachedFlattened(dataHash);
    if (!flattenedData) {
      flattenedData = LayerUtils.flattenObject(personData);
      this.cache.cacheFlattened(dataHash, flattenedData);
    }

    const fieldGroups = this.textNodeManager.groupTextNodesByField(
      allTextNodes, 
      LayerUtils.extractKeyFromLayerName, 
      LayerUtils.hasValidLayerFormat
    );

    await this.textNodeManager.batchLoadFonts(allTextNodes);

    let processedCount = 0;
    let errorCount = 0;
    const missingKeys = new Set();

    for (const [fieldName, textNodes] of fieldGroups.entries()) {
      const result = await this.processFieldGroup(fieldName, textNodes, flattenedData);
      processedCount += result.processedCount;
      errorCount += result.errorCount;
      result.missingKeys.forEach(key => missingKeys.add(key));
    }

    return { processedCount, errorCount, missingKeys };
  }

  async processFieldGroup(fieldName, textNodes, flattenedData) {
    let processedCount = 0;
    let errorCount = 0;
    const missingKeys = new Set();

    for (let instanceIndex = 0; instanceIndex < textNodes.length; instanceIndex++) {
      const textNode = textNodes[instanceIndex];
      
      try {
        let value = flattenedData[fieldName];
        
        if (value === undefined) {
          const matchingKeys = Object.keys(flattenedData).filter(key => {
            const keyParts = key.split(/[\.\[\]]+/).filter(Boolean);
            return keyParts[keyParts.length - 1] === fieldName || keyParts[0] === fieldName;
          });
          
          if (matchingKeys.length > 0) {
            const sortedKeys = LayerUtils.sortMatchingKeys(matchingKeys);
            
            // FIXED: Properly cycle through array indices for single record applied to multiple targets
            // When applying 1 record to multiple frames, we want to cycle through the available array indices
            const targetKeyIndex = instanceIndex % sortedKeys.length;
            const targetKey = sortedKeys[targetKeyIndex];
            value = flattenedData[targetKey];
            
            // Enhanced debug logging for array cycling
            console.log(`   🔄 Array cycling for ${fieldName}[${instanceIndex}]:`);
            console.log(`      Available keys: ${sortedKeys.join(', ')}`);
            console.log(`      Using index: ${targetKeyIndex} → key: ${targetKey}`);
            console.log(`      Value: ${value}`);
          }
        }
        
        if (value !== undefined && value !== '') {
          // Try to set the text, handling font loading issues
          await this.setTextSafely(textNode, String(value));
          processedCount++;
        } else {
          missingKeys.add(fieldName);
          errorCount++;
        }
        
      } catch (error) {
        console.log(`Processing error for ${fieldName}[${instanceIndex}]:`, error);
        errorCount++;
      }
    }

    return { processedCount, errorCount, missingKeys };
  }

  async setTextSafely(textNode, value) {
    try {
      // Check if this is within a component instance
      var parentInstance = this.textNodeManager.findParentInstance(textNode);
      
      if (parentInstance) {
        console.log(`📝 Setting text in component instance: ${parentInstance.name}`);
        
        // Special handling for component instances with missing fonts
        if (textNode.hasMissingFont === true) {
          console.log(`⚠️  Text node has missing font, attempting fallback...`);
          if (textNode.fontName) {
            await this.textNodeManager.loadFontSafely(textNode.fontName);
          }
        }
      }
      
      textNode.characters = value;
    } catch (error) {
      if (error.message && error.message.includes('unloaded font')) {
        console.log(`🔧 Font loading error in ${parentInstance ? 'component instance' : 'regular node'}, attempting recovery...`);
        console.log(`Font not loaded for node, attempting to load: ${textNode.fontName ? (textNode.fontName.family + ' ' + textNode.fontName.style) : 'unknown font'}`);
        try {
          // Try to load the font for this specific node
          if (textNode.fontName) {
            await this.textNodeManager.loadFontSafely(textNode.fontName);
            textNode.characters = value;
          } else {
            throw new Error('No font information available');
          }
        } catch (fontError) {
          console.log(`Failed to load font and set text:`, fontError);
          throw error; // Re-throw original error
        }
      } else {
        throw error; // Re-throw non-font errors
      }
    }
  }

  async processMultipleRecords(selection, data, originalSelection) {
    let totalProcessed = 0;
    let totalErrors = 0;
    const allMissingKeys = new Set();
    
    // FIXED: Group targets by their original parent selection to prevent "every other record" issue
    // The TargetDetector may have expanded the selection (e.g., 2 frames -> 4 children)
    // We need to ensure children from the same parent get the same record
    
    console.log(`🔧 DEBUG: processMultipleRecords called with:`);
    console.log(`   - originalSelection: ${originalSelection.length} items`);
    console.log(`   - actualTargets: ${selection.length} items`);
    console.log(`   - data: ${data.length} records`);
    
    // ENHANCED DEBUG: Show what the user actually selected vs what we're processing
    console.log(`🔧 ENHANCED DEBUG: User selection vs actual targets:`);
    originalSelection.forEach((node, index) => {
      console.log(`   Original ${index}: "${node.name}" (${node.type})`);
    });
    selection.forEach((node, index) => {
      console.log(`   Target ${index}: "${node.name}" (${node.type})`);
    });
    
    // Create a map to track which targets belong to which original parent
    const targetToParentMap = new Map();
    const parentToTargetsMap = new Map();
    
    // Group targets by their original parent
    for (let i = 0; i < originalSelection.length; i++) {
      const originalParent = originalSelection[i];
      const targetsForThisParent = [];
      
      console.log(`🔧 DEBUG: Checking parent ${i}: "${originalParent.name}"`);
      
      // Find all targets that belong to this original parent
      for (const target of selection) {
        if (target === originalParent || this.isChildOf(target, originalParent)) {
          targetsForThisParent.push(target);
          targetToParentMap.set(target, originalParent);
          console.log(`   ✅ Target "${target.name}" belongs to parent "${originalParent.name}"`);
        }
      }
      
      if (targetsForThisParent.length > 0) {
        parentToTargetsMap.set(originalParent, targetsForThisParent);
        console.log(`   📦 Parent "${originalParent.name}" has ${targetsForThisParent.length} targets`);
      } else {
        console.log(`   ❌ Parent "${originalParent.name}" has no targets`);
      }
    }
    
    // Process each parent group with its corresponding data record
    let parentIndex = 0;
    console.log(`🔧 DEBUG: Processing ${parentToTargetsMap.size} parent groups`);
    
    for (const [originalParent, targets] of parentToTargetsMap) {
      const recordIndex = parentIndex % data.length;
      const personData = data[recordIndex];
      
      console.log(`🎯 Processing parent "${originalParent.name}" (${targets.length} targets) with record ${recordIndex}`);
      console.log(`   📋 Record data: ${JSON.stringify(personData).substring(0, 100)}...`);
      
      // CRITICAL DEBUG: Show which targets get which records
      console.log(`   🎯 TARGET-TO-RECORD MAPPING:`);
      targets.forEach((target, targetIndex) => {
        console.log(`      Target "${target.name}" → Record ${recordIndex}`);
      });
      
      // Process all targets for this parent with the same record
      for (const target of targets) {
        const originalSelectionState = figma.currentPage.selection;
        figma.currentPage.selection = [target];
        
        const result = await this.processSelection([target], [personData]);
        
        figma.currentPage.selection = originalSelectionState;
        
        totalProcessed += result.processedCount;
        totalErrors += result.errorCount;
        result.missingKeys.forEach(key => allMissingKeys.add(key));
      }
      
      parentIndex++;
    }
    
    // FINAL DEBUG SUMMARY: Show complete record assignment
    console.log(`🎯 FINAL RECORD ASSIGNMENT SUMMARY:`);
    let targetIndex = 0;
    for (const [originalParent, targets] of parentToTargetsMap) {
      const recordIndex = Array.from(parentToTargetsMap.keys()).indexOf(originalParent) % data.length;
      console.log(`   Parent "${originalParent.name}" used record ${recordIndex}:`);
      targets.forEach(target => {
        console.log(`      Target ${targetIndex}: "${target.name}" → Record ${recordIndex}`);
        targetIndex++;
      });
    }
    console.log(`🎯 If you see records 0,2,4,6 instead of 0,1,2,3, the issue is in selection expansion!`);
    
    return { 
      processedCount: totalProcessed, 
      errorCount: totalErrors, 
      missingKeys: allMissingKeys 
    };
  }

  // Helper method to check if a node is a child of another node
  isChildOf(childNode, parentNode) {
    let current = childNode.parent;
    while (current) {
      if (current === parentNode) {
        return true;
      }
      current = current.parent;
    }
    return false;
  }

  validateSelection(selection) {
    const errors = [];
    
    if (!selection || selection.length === 0) {
      errors.push('Please select some objects containing text first');
    }
    
    if (!LayerUtils.isSelectionGroupedOrFramed(selection)) {
      errors.push('Selected content must be inside a group, frame, or component instance. This data cannot be reliably updated without being in a container.');
    }
    
    return {
      isValid: errors.length === 0,
      errors
    };
  }
}

const STORAGE_KEY = 'content-swapper-data';
const DATASETS_KEY = 'content-swapper-datasets';
const MAX_DATASETS = 5;

// ============================================================================
// STORAGE MODULES
// ============================================================================

// DataStorage.js - Handles basic data storage and retrieval
class DataStorage {
  constructor() {
    this.storageKey = STORAGE_KEY;
  }

  async saveData(data) {
    try {
      await figma.clientStorage.setAsync(this.storageKey, data);
      console.log('Data saved successfully');
      return { success: true };
    } catch (error) {
      console.log('Error saving data:', error);
      return { success: false, error: error.message };
    }
  }

  async loadData() {
    try {
      const savedData = await figma.clientStorage.getAsync(this.storageKey);
      return { success: true, data: savedData };
    } catch (error) {
      console.log('Error loading saved data:', error);
      return { success: false, error: error.message };
    }
  }

  async clearData() {
    try {
      await figma.clientStorage.setAsync(this.storageKey, null);
      return { success: true };
    } catch (error) {
      console.log('Error clearing data:', error);
      return { success: false, error: error.message };
    }
  }
}

// DatasetManager.js - Manages dataset collection with size limits
class DatasetManager {
  constructor(feedbackManager) {
    this.datasetsKey = DATASETS_KEY;
    this.maxDatasets = MAX_DATASETS;
    this.feedbackManager = feedbackManager;
  }

  async loadAllDatasets() {
    try {
      const datasets = await figma.clientStorage.getAsync(this.datasetsKey);
      return { success: true, datasets: datasets || {} };
    } catch (error) {
      console.log('Error loading datasets:', error);
      return { success: false, error: error.message, datasets: {} };
    }
  }

  async saveDataset(name, data) {
    try {
      const datasets = await figma.clientStorage.getAsync(this.datasetsKey) || {};
      
      if (Object.keys(datasets).length >= this.maxDatasets && !datasets[name]) {
        const message = `Maximum ${this.maxDatasets} datasets allowed`;
        if (this.feedbackManager) {
          this.feedbackManager.sendMessage({
            type: 'dataset-saved',
            success: false,
            message: message
          });
        }
        return { success: false, error: message };
      }
      
      datasets[name] = {
        data: data,
        created: new Date().toISOString()
      };
      
      await figma.clientStorage.setAsync(this.datasetsKey, datasets);
      
      if (this.feedbackManager) {
        this.feedbackManager.sendMessage({
          type: 'dataset-saved',
          success: true,
          name: name,
          data: data
        });
      }
      
      console.log(`Dataset "${name}" saved successfully`);
      return { success: true, name: name, data: data };
    } catch (error) {
      console.log('Error saving dataset:', error);
      const message = error.message;
      if (this.feedbackManager) {
        this.feedbackManager.sendMessage({
          type: 'dataset-saved',
          success: false,
          message: message
        });
      }
      return { success: false, error: message };
    }
  }

  async deleteDataset(name) {
    try {
      const datasets = await figma.clientStorage.getAsync(this.datasetsKey) || {};
      
      if (!datasets[name]) {
        const message = 'Dataset not found';
        if (this.feedbackManager) {
          this.feedbackManager.sendMessage({
            type: 'dataset-deleted',
            success: false,
            message: message
          });
        }
        return { success: false, error: message };
      }
      
      delete datasets[name];
      await figma.clientStorage.setAsync(this.datasetsKey, datasets);
      
      if (this.feedbackManager) {
        this.feedbackManager.sendMessage({
          type: 'dataset-deleted',
          success: true,
          name: name
        });
      }
      
      console.log(`Dataset "${name}" deleted successfully`);
      return { success: true, name: name };
    } catch (error) {
      console.log('Error deleting dataset:', error);
      const message = error.message;
      if (this.feedbackManager) {
        this.feedbackManager.sendMessage({
          type: 'dataset-deleted',
          success: false,
          message: message
        });
      }
      return { success: false, error: message };
    }
  }

  async getDataset(name) {
    try {
      const datasets = await figma.clientStorage.getAsync(this.datasetsKey) || {};
      return { success: true, dataset: datasets[name] || null };
    } catch (error) {
      console.log('Error getting dataset:', error);
      return { success: false, error: error.message };
    }
  }

  async listDatasets() {
    try {
      const datasets = await figma.clientStorage.getAsync(this.datasetsKey) || {};
      const datasetList = Object.keys(datasets).map(name => ({
        name: name,
        created: datasets[name].created,
        size: JSON.stringify(datasets[name].data).length
      }));
      return { success: true, datasets: datasetList };
    } catch (error) {
      console.log('Error listing datasets:', error);
      return { success: false, error: error.message };
    }
  }
}

// ============================================================================
// STORAGE FUNCTIONS (Replaced by DataStorage and DatasetManager classes)
// ============================================================================

// Legacy functions removed - now handled by:
// - DataStorage class for basic data operations
// - DatasetManager class for dataset management with UI feedback

// ============================================================================
// WRAPPER FUNCTIONS FOR UI COMPATIBILITY
// ============================================================================

// These wrapper functions maintain compatibility with the existing UI
// while delegating to the new modular architecture

async function loadSavedData() {
  const result = await dataStorage.loadData();
  if (result.success && result.data) {
    feedbackManager.sendMessage({
      type: 'saved-data-loaded',
      data: result.data
    });
  }
}

async function loadSavedDatasets() {
  const result = await datasetManager.loadAllDatasets();
  feedbackManager.sendMessage({
    type: 'datasets-loaded',
    datasets: result.datasets
  });
}

async function saveDataset(name, data) {
  await datasetManager.saveDataset(name, data);
  // FeedbackManager handles the response message
}

async function deleteDataset(name) {
  await datasetManager.deleteDataset(name);
  // FeedbackManager handles the response message
}

async function saveData(data) {
  const result = await dataStorage.saveData(data);
  if (result.success) {
    console.log('Data saved successfully');
  } else {
    console.log('Error saving data:', result.error);
  }
}

// ============================================================================
// UTILITY FUNCTIONS (Keep existing)
// ============================================================================

// Utility functions are now in LayerUtils module

// ============================================================================
// CORE PROCESSING - Using DataProcessor class
// ============================================================================

function initializeProcessors() {
  if (!cacheManager) {
    cacheManager = new CacheManager();
    textNodeManager = new TextNodeManager(cacheManager);
    dataProcessor = new DataProcessor(textNodeManager, cacheManager);
  }
}

async function processContentSwap(data) {
  try {
    initializeProcessors();
    await dataStorage.saveData(data);
    
    const originalSelection = figma.currentPage.selection;
    
    // Use TargetDetector to determine actual processing targets
    const targetDetector = new TargetDetector(textNodeManager);
    const actualTargets = targetDetector.detectActualTargets(originalSelection);

    // Validate using actual targets
    const validationResult = dataProcessor.validateSelection(actualTargets);
    if (!validationResult.isValid) {
      feedbackManager.sendProcessingComplete(false, validationResult.errors[0]);
      return;
    }

    // Pre-load all fonts from all targets to avoid font loading issues
    console.log('🎨 Pre-loading fonts from all targets...');
    const allTextNodes = textNodeManager.findTextNodesFromSelection(actualTargets);
    await textNodeManager.batchLoadFonts(allTextNodes);
    console.log('✅ Font pre-loading completed');

    let result;
    if (data.length === 1) {
      // Single record mode - apply same record to each target
      result = await dataProcessor.processSelection(actualTargets, data);
    } else {
      // Multiple records mode - cycle through data using actual targets
      result = await dataProcessor.processMultipleRecords(actualTargets, data, originalSelection);
    }

    // Format and send result using FeedbackManager
    const formattedResult = feedbackManager.formatProcessingResult(result);
    feedbackManager.sendProcessingComplete(formattedResult.success, formattedResult.message);
    
  } catch (error) {
    feedbackManager.sendProcessingComplete(false, `Error: ${error.message}`);
  }
}

// ============================================================================
// CORE PROCESSING - Now handled by DataProcessor class
// ============================================================================

// ============================================================================
// MAPPING FUNCTIONS - Using modular architecture
// ============================================================================

async function findTextForMapping(datasetName) {
  try {
    initializeProcessors();
    const selection = figma.currentPage.selection;
    
    if (selection.length === 0) {
      feedbackManager.sendMessage({
        type: 'text-found-for-mapping',
        success: false,
        message: 'Please select some objects containing text first'
      });
      return;
    }
    
    const allTextNodes = textNodeManager.findTextNodesFromSelection(selection);
    
    if (allTextNodes.length === 0) {
      feedbackManager.sendMessage({
        type: 'text-found-for-mapping',
        success: false,
        message: 'No text objects found in selection'
      });
      return;
    }
    
    // Group by layer name
    const layerGroups = new Map();
    allTextNodes.forEach(node => {
      const layerName = node.name;
      if (!layerGroups.has(layerName)) {
        layerGroups.set(layerName, {
          layerName: layerName,
          nodeIds: [],
          examples: []
        });
      }
      
      layerGroups.get(layerName).nodeIds.push(node.id);
      layerGroups.get(layerName).examples.push(node.characters);
    });
    
    const layerItems = Array.from(layerGroups.values()).map(group => ({
      layerName: group.layerName,
      nodeIds: group.nodeIds,
      count: group.nodeIds.length,
      type: 'individual',
      examples: [...new Set(group.examples)].slice(0, 3)
    }));
    
    feedbackManager.sendMessage({
      type: 'text-found-for-mapping',
      success: true,
      datasetName: datasetName,
      layerItems: layerItems,
      patterns: []
    });
    
  } catch (error) {
    feedbackManager.sendMessage({
      type: 'text-found-for-mapping',
      success: false,
      message: `Error: ${error.message}`
    });
  }
}

async function processTextMapping(mappings) {
  try {
    let processedCount = 0;
    let errorCount = 0;
    
    for (const mapping of mappings) {
      for (const nodeId of mapping.layerItem.nodeIds) {
        const textNode = figma.getNodeById(nodeId);
        
        if (textNode && textNode.type === 'TEXT') {
          textNode.name = `{{${mapping.fieldName}}}`;
          processedCount++;
        } else {
          errorCount++;
        }
      }
    }
    
    // Format result using FeedbackManager
    const formattedResult = feedbackManager.formatMappingResult(processedCount, errorCount);
    feedbackManager.sendMessage({
      type: 'mapping-complete',
      success: formattedResult.success,
      message: formattedResult.message
    });
    
  } catch (error) {
    feedbackManager.sendMessage({
      type: 'mapping-complete',
      success: false,
      message: `Error: ${error.message}`
    });
  }
}

// ============================================================================
// UI MODULES
// ============================================================================

// APIKeyManager.js - Manages secure API key storage and validation
class APIKeyManager {
  constructor() {
    this.apiKeyStorageKey = 'groq-api-key';
  }

  async saveAPIKey(apiKey) {
    try {
      await figma.clientStorage.setAsync(this.apiKeyStorageKey, apiKey);
      return { success: true };
    } catch (error) {
      console.log('Error saving API key:', error);
      return { success: false, error: error.message };
    }
  }

  async getAPIKey() {
    try {
      const apiKey = await figma.clientStorage.getAsync(this.apiKeyStorageKey);
      return { success: true, apiKey: apiKey || null };
    } catch (error) {
      console.log('Error getting API key:', error);
      return { success: false, error: error.message };
    }
  }

  async clearAPIKey() {
    try {
      await figma.clientStorage.setAsync(this.apiKeyStorageKey, null);
      return { success: true };
    } catch (error) {
      console.log('Error clearing API key:', error);
      return { success: false, error: error.message };
    }
  }

  validateAPIKey(apiKey) {
    if (!apiKey) {
      return { valid: false, error: 'API key is required' };
    }
    
    if (typeof apiKey !== 'string') {
      return { valid: false, error: 'API key must be a string' };
    }
    
    if (apiKey.length < 10) {
      return { valid: false, error: 'API key appears to be too short' };
    }
    
    // Basic format check - Groq keys typically start with 'gsk_'
    if (!apiKey.startsWith('gsk_')) {
      return { valid: false, error: 'API key should start with "gsk_"' };
    }
    
    return { valid: true };
  }
}

// FeedbackManager.js - Manages UI feedback and messaging
class FeedbackManager {
  constructor() {
    this.messageQueue = [];
    this.isProcessing = false;
  }

  // Send message to UI
  sendMessage(message) {
    try {
      figma.ui.postMessage(message);
      console.log('Message sent to UI:', message.type);
    } catch (error) {
      console.log('Error sending message to UI:', error);
    }
  }

  // Send success message with optional data
  sendSuccess(type, message, data = {}) {
    this.sendMessage(Object.assign({
      type: type,
      success: true,
      message: message
    }, data));
  }

  // Send error message
  sendError(type, message, data = {}) {
    this.sendMessage(Object.assign({
      type: type,
      success: false,
      message: message
    }, data));
  }

  // Send processing complete message
  sendProcessingComplete(success, message, data = {}) {
    this.sendMessage(Object.assign({
      type: 'processing-complete',
      success: success,
      message: message
    }, data));
  }

  // Send notification to Figma
  notify(message, options = {}) {
    try {
      figma.notify(message, options);
    } catch (error) {
      console.log('Error sending notification:', error);
    }
  }

  // Format processing results for UI
  formatProcessingResult(result) {
    let message = '';
    let success = true;
    
    if (result.processedCount > 0) {
      message += `✅ Updated ${result.processedCount} text layer${result.processedCount === 1 ? '' : 's'}`;
    }
    
    if (result.missingKeys && result.missingKeys.size > 0) {
      const missingKeysList = Array.from(result.missingKeys).join(', ');
      message += `\n❌ Missing JSON keys: ${missingKeysList}`;
      this.notify(`Missing keys in JSON data: ${missingKeysList}`, { timeout: 3000 });
      success = false;
    }
    
    if (result.processedCount === 0 && result.errorCount === 0) {
      message = 'No matching layers found. Layer names should be formatted as {{keyname}}';
      success = false;
    }
    
    return {
      success: success,
      message: message || 'Processing completed'
    };
  }

  // Format mapping results for UI
  formatMappingResult(processedCount, errorCount) {
    let message = '';
    
    if (processedCount > 0) {
      message = `✅ Updated ${processedCount} layer name${processedCount === 1 ? '' : 's'} to {{fieldname}} format`;
    }
    
    if (errorCount > 0) {
      message += `\n⚠️ Failed to update ${errorCount} layer${errorCount === 1 ? '' : 's'}`;
    }
    
    return {
      success: processedCount > 0,
      message: message || 'No layers were updated'
    };
  }
}

// MessageHandler.js - Handles all message routing and processing
class MessageHandler {
  constructor(dataStorage, datasetManager, feedbackManager) {
    this.dataStorage = dataStorage;
    this.datasetManager = datasetManager;
    this.feedbackManager = feedbackManager;
    this.targetDetector = null;
    this.isInitialized = false;
    this.apiKeyManager = new APIKeyManager();
  }

  // Initialize processors if not already done
  initializeProcessors() {
    if (!this.isInitialized) {
      if (!cacheManager) {
        cacheManager = new CacheManager();
        textNodeManager = new TextNodeManager(cacheManager);
        dataProcessor = new DataProcessor(textNodeManager, cacheManager);
      }
      this.targetDetector = new TargetDetector(textNodeManager);
      this.isInitialized = true;
    }
  }

  // Route messages to appropriate handlers
  async handleMessage(msg) {
    try {
      switch (msg.type) {
        case 'load-saved-data':
          await this.handleLoadSavedData();
          break;
          
        case 'load-datasets':
          await this.handleLoadDatasets();
          break;
          
        case 'save-dataset':
          await this.handleSaveDataset(msg.name, msg.data);
          break;
          
        case 'delete-dataset':
          await this.handleDeleteDataset(msg.name);
          break;
          
        case 'process-content-swap':
          await this.handleProcessContentSwap(msg.data);
          break;
          
        case 'find-text-for-mapping':
          await this.handleFindTextForMapping(msg.datasetName);
          break;
          
        case 'process-text-mapping':
          await this.handleProcessTextMapping(msg.mappings);
          break;
          
        case 'save-api-key':
          await this.handleSaveAPIKey(msg.apiKey);
          break;
          
        case 'get-api-key':
          await this.handleGetAPIKey();
          break;
          
        case 'clear-api-key':
          await this.handleClearAPIKey();
          break;
          
        case 'test-api-key':
          await this.handleTestAPIKey(msg.apiKey);
          break;
          
        case 'generate-ai-content':
          await this.handleGenerateAIContent(msg);
          break;
          
        case 'check-selection-status':
          await this.handleCheckSelectionStatus();
          break;
          
        case 'analyze-selection-content':
          await this.handleAnalyzeSelectionContent(msg.prompt);
          break;
          
        case 'preview-content-modification':
          await this.handlePreviewContentModification(msg.prompt, msg.options, msg.analysisData);
          break;
          
        case 'apply-content-modification':
          await this.handleApplyContentModification(msg.modificationData);
          break;
          
        case 'close':
          figma.closePlugin();
          break;
          
        default:
          console.log('Unknown message type:', msg.type);
      }
    } catch (error) {
      console.log('Error handling message:', error);
      this.feedbackManager.sendError('error', `Error: ${error.message}`);
    }
  }

  // Handle load saved data
  async handleLoadSavedData() {
    const result = await this.dataStorage.loadData();
    if (result.success && result.data) {
      this.feedbackManager.sendMessage({
        type: 'saved-data-loaded',
        data: result.data
      });
    }
  }

  // Handle load datasets
  async handleLoadDatasets() {
    const result = await this.datasetManager.loadAllDatasets();
    this.feedbackManager.sendMessage({
      type: 'datasets-loaded',
      datasets: result.datasets
    });
  }

  // Handle save dataset
  async handleSaveDataset(name, data) {
    await this.datasetManager.saveDataset(name, data);
    // FeedbackManager handles the response message
  }

  // Handle delete dataset
  async handleDeleteDataset(name) {
    await this.datasetManager.deleteDataset(name);
    // FeedbackManager handles the response message
  }

  // Handle process content swap
  async handleProcessContentSwap(data) {
    // This calls the existing processContentSwap function
    await processContentSwap(data);
  }

  // Handle find text for mapping
  async handleFindTextForMapping(datasetName) {
    // This calls the existing findTextForMapping function
    await findTextForMapping(datasetName);
  }

  // Handle process text mapping
  async handleProcessTextMapping(mappings) {
    // This calls the existing processTextMapping function
    await processTextMapping(mappings);
  }

  // Handle save API key
  async handleSaveAPIKey(apiKey) {
    const result = await this.apiKeyManager.saveAPIKey(apiKey);
    this.feedbackManager.sendMessage({
      type: 'api-key-saved',
      success: result.success,
      message: result.success ? 'API key saved successfully' : result.error
    });
  }

  // Handle get API key
  async handleGetAPIKey() {
    const result = await this.apiKeyManager.getAPIKey();
    this.feedbackManager.sendMessage({
      type: 'api-key-loaded',
      success: result.success,
      hasApiKey: !!(result.apiKey),
      message: result.success ? 'API key loaded' : result.error
    });
  }

  // Handle clear API key
  async handleClearAPIKey() {
    const result = await this.apiKeyManager.clearAPIKey();
    this.feedbackManager.sendMessage({
      type: 'api-key-cleared',
      success: result.success,
      message: result.success ? 'API key cleared successfully' : result.error
    });
  }

  // Handle test API key
  async handleTestAPIKey(apiKey) {
    const validation = this.apiKeyManager.validateAPIKey(apiKey);
    if (!validation.valid) {
      this.feedbackManager.sendMessage({
        type: 'api-key-tested',
        success: false,
        message: validation.error
      });
      return;
    }

    // Test with a simple prompt (use simple text response for API key test)
    const testResult = await callGroq('Say "Hello, API key is working!" in exactly 5 words.', apiKey, { 
      outputFormat: 'json', 
      recordCount: 1,
      temperature: 0.1,
      maxTokens: 50
    });
    
    this.feedbackManager.sendMessage({
      type: 'api-key-tested',
      success: testResult.success,
      message: testResult.success ? 'API key is working!' : testResult.error,
      response: testResult.success ? testResult.content : null
    });
  }

  // Handle generate AI content with enhanced parameters
  async handleGenerateAIContent(requestData) {
    const prompt = requestData.prompt;
    const options = {
      model: requestData.model || 'llama-3.1-8b-instant',
      temperature: requestData.temperature || 0.7,
      maxTokens: requestData.maxTokens || 1024,
      outputFormat: requestData.outputFormat || 'json',
      recordCount: requestData.recordCount || 3,
      template: requestData.template || null,
      useContext: requestData.useContext || false
    };
    
    const result = await callGroq(prompt, null, options);
    
    this.feedbackManager.sendMessage({
      type: 'ai-content-generated',
      success: result.success,
      message: result.success ? 'Content generated successfully' : result.error,
      content: result.success ? result.content : null,
      rawContent: result.success ? result.rawContent : null,
      usage: result.usage || null,
      config: result.config || null
    });
  }
  
  // Handle check selection status
  async handleCheckSelectionStatus() {
    this.initializeProcessors();
    
    const selection = figma.currentPage.selection;
    const hasSelection = selection.length > 0;
    
    let textNodeCount = 0;
    if (hasSelection) {
      const allTextNodes = textNodeManager.findTextNodesFromSelection(selection);
      textNodeCount = allTextNodes.length;
    }
    
    this.feedbackManager.sendMessage({
      type: 'selection-status-checked',
      hasSelection: hasSelection,
      selectionCount: selection.length,
      textNodeCount: textNodeCount
    });
  }
  
  // Handle analyze selection content
  async handleAnalyzeSelectionContent(prompt) {
    this.initializeProcessors();
    
    const selection = figma.currentPage.selection;
    if (selection.length === 0) {
      this.feedbackManager.sendMessage({
        type: 'content-analysis-complete',
        success: false,
        message: 'No objects selected. Please select frames to analyze.'
      });
      return;
    }
    
    try {
      const contentAnalyzer = new ContentAnalyzer(textNodeManager);
      const contentMap = contentAnalyzer.extractContentMap(selection);
      const report = contentAnalyzer.generateAnalysisReport(contentMap);
      
      this.feedbackManager.sendMessage({
        type: 'content-analysis-complete',
        success: true,
        analysisData: {
          contentMap: contentMap,
          report: report,
          frameCount: report.totalFrames,
          totalTextNodes: report.totalTextNodes,
          prompt: prompt
        }
      });
      
    } catch (error) {
      console.log('Error analyzing selection content:', error);
      this.feedbackManager.sendMessage({
        type: 'content-analysis-complete',
        success: false,
        message: 'Error analyzing content: ' + error.message
      });
    }
  }
  
  // Handle preview content modification
  async handlePreviewContentModification(prompt, options, analysisData) {
    this.initializeProcessors();
    
    if (!analysisData || !analysisData.contentMap) {
      this.feedbackManager.sendMessage({
        type: 'content-modification-preview',
        success: false,
        message: 'No content analysis data available. Please analyze selection first.'
      });
      return;
    }
    
    try {
      const contentModifier = new IntelligentContentModifier();
      const modificationResult = await contentModifier.processModificationRequest(
        analysisData.contentMap,
        prompt,
        options
      );
      
      if (!modificationResult.success) {
        this.feedbackManager.sendMessage({
          type: 'content-modification-preview',
          success: false,
          message: modificationResult.error
        });
        return;
      }
      
      this.feedbackManager.sendMessage({
        type: 'content-modification-preview',
        success: true,
        previewData: {
          modifications: modificationResult.modifications,
          prompt: prompt,
          options: options,
          analysisData: analysisData
        }
      });
      
    } catch (error) {
      console.log('Error generating preview:', error);
      this.feedbackManager.sendMessage({
        type: 'content-modification-preview',
        success: false,
        message: 'Error generating preview: ' + error.message
      });
    }
  }
  
  // Handle apply content modification
  async handleApplyContentModification(modificationData) {
    this.initializeProcessors();
    
    if (!modificationData || !modificationData.modifications) {
      this.feedbackManager.sendMessage({
        type: 'content-modification-applied',
        success: false,
        message: 'No modification data available. Please preview changes first.'
      });
      return;
    }
    
    try {
      const contentModifier = new IntelligentContentModifier();
      const results = await contentModifier.applyModifications(modificationData.modifications);
      
      this.feedbackManager.sendMessage({
        type: 'content-modification-applied',
        success: true,
        results: results
      });
      
    } catch (error) {
      console.log('Error applying modifications:', error);
      this.feedbackManager.sendMessage({
        type: 'content-modification-applied',
        success: false,
        message: 'Error applying modifications: ' + error.message
      });
    }
  }
}

// ============================================================================
// GLOBAL MODULE INITIALIZATION
// ============================================================================

// Initialize all modules globally for use by both message handler and wrapper functions
const feedbackManager = new FeedbackManager();
const dataStorage = new DataStorage();
const datasetManager = new DatasetManager(feedbackManager);

// ============================================================================
// MESSAGE HANDLER - Using modular architecture
// ============================================================================

const messageHandler = new MessageHandler(dataStorage, datasetManager, feedbackManager);

figma.ui.onmessage = async (msg) => {
  await messageHandler.handleMessage(msg);
};

// TargetDetector.js - Smart container detection for optimal processing targets
class TargetDetector {
  constructor(textNodeManager) {
    this.textNodeManager = textNodeManager;
  }
  
  detectActualTargets(originalSelection) {
    let actualTargets = [];
    
    console.log(`🔍 SMART CONTAINER DETECTION: Processing ${originalSelection.length} selected nodes`);
    
    // Track expansion statistics for debugging
    let expansionStats = {
      nodesWithDirectLayerNames: 0,
      nodesRequiringExpansion: 0,
      totalChildrenAdded: 0,
      originalCount: originalSelection.length,
      finalCount: 0,
      framesWithDirectLayerNames: 0,
      groupsWithDirectLayerNames: 0,
      instancesWithDirectLayerNames: 0
    };
    
    for (const selectedNode of originalSelection) {
      console.log(`📦 Checking node: ${selectedNode.name} (type: ${selectedNode.type})`);
      
      // Check if this node has direct {{layernames}}
      const directTextNodes = this.textNodeManager.findDirectTextNodes(selectedNode);
      const hasDirectLayerNames = directTextNodes.some(node => 
        LayerUtils.hasValidLayerFormat(node.name)
      );
      
      console.log(`   📝 Direct text nodes found: ${directTextNodes.length}`);
      console.log(`   🏷️  Has direct {{layernames}}: ${hasDirectLayerNames}`);
      
      if (hasDirectLayerNames) {
        console.log(`   ✅ Using node as-is (has direct {{layernames}})`);
        actualTargets.push(selectedNode);
        expansionStats.nodesWithDirectLayerNames++;
        
        // Track node type for instance-specific statistics
        if (selectedNode.type === 'FRAME') {
          expansionStats.framesWithDirectLayerNames++;
        } else if (selectedNode.type === 'GROUP') {
          expansionStats.groupsWithDirectLayerNames++;
        } else if (selectedNode.type === 'INSTANCE') {
          expansionStats.instancesWithDirectLayerNames++;
        }
      } else if ('children' in selectedNode) {
        console.log(`   👶 Checking ${selectedNode.children.length} children for {{layernames}}`);
        
        // No direct {{layernames}}, check if children frames have them
        const childrenWithLayerNames = [];
        
        for (const child of selectedNode.children) {
          if (child.type === 'FRAME' || child.type === 'GROUP' || child.type === 'INSTANCE') {
            const childTextNodes = this.textNodeManager.findAllTextNodes(child);
            const hasChildLayerNames = childTextNodes.some(node => 
              LayerUtils.hasValidLayerFormat(node.name)
            );
            
            console.log(`      🔸 Child: ${child.name} (type: ${child.type}) - has {{layernames}}: ${hasChildLayerNames}`);
            
            if (hasChildLayerNames) {
              childrenWithLayerNames.push(child);
            }
          }
        }
        
        // If we found children with {{layernames}}, use them instead
        if (childrenWithLayerNames.length > 0) {
          console.log(`   🎯 Found ${childrenWithLayerNames.length} children with {{layernames}}, using them as targets`);
          actualTargets.push(...childrenWithLayerNames);
          expansionStats.nodesRequiringExpansion++;
          expansionStats.totalChildrenAdded += childrenWithLayerNames.length;
        } else {
          console.log(`   🔄 No children with {{layernames}}, using original selection`);
          actualTargets.push(selectedNode);
          expansionStats.nodesWithDirectLayerNames++;
        }
      } else {
        console.log(`   ✅ Using node as-is (no children)`);
        actualTargets.push(selectedNode);
        expansionStats.nodesWithDirectLayerNames++;
      }
    }

    expansionStats.finalCount = actualTargets.length;
    
    console.log(`🎯 Final targets: ${actualTargets.length} nodes`);
    actualTargets.forEach((target, index) => {
      console.log(`   Target ${index + 1}: ${target.name} (type: ${target.type})`);
    });
    
    // ENHANCED EXPANSION ANALYSIS
    console.log(`🚨 SELECTION EXPANSION ANALYSIS:`);
    console.log(`   - User selected: ${expansionStats.originalCount} objects`);
    console.log(`   - Nodes with direct {{layernames}}: ${expansionStats.nodesWithDirectLayerNames}`);
    console.log(`     • Frames: ${expansionStats.framesWithDirectLayerNames}`);
    console.log(`     • Groups: ${expansionStats.groupsWithDirectLayerNames}`);
    console.log(`     • Instances: ${expansionStats.instancesWithDirectLayerNames}`);
    console.log(`   - Nodes requiring expansion: ${expansionStats.nodesRequiringExpansion}`);
    console.log(`   - Total children added: ${expansionStats.totalChildrenAdded}`);
    console.log(`   - Final processing targets: ${expansionStats.finalCount}`);
    console.log(`   - Expansion ratio: ${(expansionStats.finalCount / expansionStats.originalCount).toFixed(2)}x`);
    
    // CRITICAL CONSISTENCY CHECK
    if (expansionStats.finalCount > expansionStats.originalCount) {
      console.log(`   - ⚠️  WARNING: Selection was expanded! This requires parent-level data cycling`);
      console.log(`   - 🔧 CONSISTENCY CHECK: processMultipleRecords MUST group by original parent`);
      console.log(`   - 📊 Expected behavior: Each original parent gets unique record`);
    } else {
      console.log(`   - ✅ No expansion occurred - direct 1:1 mapping should work`);
    }
    
    // DETECT MIXED SCENARIOS (common source of issues)
    if (expansionStats.nodesWithDirectLayerNames > 0 && expansionStats.nodesRequiringExpansion > 0) {
      console.log(`   - ⚠️  MIXED SCENARIO DETECTED: Some nodes have direct {{layernames}}, others require expansion`);
      console.log(`   - 🔧 This can cause inconsistent behavior - ensure all selected nodes have similar structure`);
    }
    
    // DETECT COMPONENT INSTANCE SCENARIOS
    if (expansionStats.instancesWithDirectLayerNames > 0) {
      console.log(`   - 🔧 COMPONENT INSTANCE DETECTED: ${expansionStats.instancesWithDirectLayerNames} instances found`);
      console.log(`   - 📝 Using enhanced font handling for component instances`);
    }

    return actualTargets;
  }

  // Validate targets for processing readiness
  validateTargets(targets) {
    const stats = {
      totalTargets: targets.length,
      validTargets: 0,
      targetTypes: new Map(),
      hasTextNodes: 0
    };

    targets.forEach(target => {
      // Count target types
      const type = target.type;
      stats.targetTypes.set(type, (stats.targetTypes.get(type) || 0) + 1);

      // Check if target is valid (FRAME, GROUP, or INSTANCE)
      if (type === 'FRAME' || type === 'GROUP' || type === 'INSTANCE') {
        stats.validTargets++;
      }

      // Check if target has text nodes
      const textNodes = this.textNodeManager.findAllTextNodes(target);
      if (textNodes.length > 0) {
        stats.hasTextNodes++;
      }
    });

    return stats;
  }
}

// ContentAnalyzer.js - Analyzes content in selected frames for modification
class ContentAnalyzer {
  constructor(textNodeManager) {
    this.textNodeManager = textNodeManager;
  }

  extractContentMap(selectedFrames) {
    const contentMap = [];
    
    for (var i = 0; i < selectedFrames.length; i++) {
      const frame = selectedFrames[i];
      const textNodes = this.textNodeManager.findAllTextNodes(frame);
      
      const frameContent = {
        frameId: frame.id,
        frameName: frame.name,
        frameType: frame.type,
        textElements: []
      };
      
      for (var j = 0; j < textNodes.length; j++) {
        const textNode = textNodes[j];
        frameContent.textElements.push({
          nodeId: textNode.id,
          layerName: textNode.name,
          content: textNode.characters,
          fontSize: textNode.fontSize,
          fontFamily: textNode.fontName ? textNode.fontName.family : 'Unknown',
          context: this.inferContentType(textNode.name, textNode.characters),
          position: {
            x: textNode.x,
            y: textNode.y
          }
        });
      }
      
      contentMap.push(frameContent);
    }
    
    return contentMap;
  }
  
  inferContentType(layerName, content) {
    // Convert to lowercase for case-insensitive matching
    const lowerLayerName = layerName.toLowerCase();
    const lowerContent = content.toLowerCase();
    
    // Address detection
    if (lowerLayerName.includes('address') || this.looksLikeAddress(content)) {
      return 'address';
    }
    
    // Status detection
    if (lowerLayerName.includes('status') || this.looksLikeStatus(content)) {
      return 'status';
    }
    
    // Action detection
    if (lowerLayerName.includes('action') || lowerLayerName.includes('button') || this.looksLikeAction(content)) {
      return 'action';
    }
    
    // Name detection
    if (lowerLayerName.includes('name') || lowerLayerName.includes('title') || this.looksLikeName(content)) {
      return 'name';
    }
    
    // Phone detection
    if (lowerLayerName.includes('phone') || this.looksLikePhone(content)) {
      return 'phone';
    }
    
    // Email detection
    if (lowerLayerName.includes('email') || this.looksLikeEmail(content)) {
      return 'email';
    }
    
    // Date detection
    if (lowerLayerName.includes('date') || this.looksLikeDate(content)) {
      return 'date';
    }
    
    // Price detection
    if (lowerLayerName.includes('price') || lowerLayerName.includes('cost') || this.looksLikePrice(content)) {
      return 'price';
    }
    
    return 'text';
  }
  
  looksLikeAddress(content) {
    // Simple address detection patterns
    const addressPatterns = [
      /\d+\s+[A-Za-z\s]+(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Dr|Drive|Ln|Lane|Ct|Court|Pl|Place)/i,
      /\d+\s+[A-Za-z\s]+,\s*[A-Za-z\s]+\s+[A-Z]{2}/i,
      /\d{5}(?:-\d{4})?/  // ZIP code
    ];
    
    for (var i = 0; i < addressPatterns.length; i++) {
      if (addressPatterns[i].test(content)) {
        return true;
      }
    }
    return false;
  }
  
  looksLikeStatus(content) {
    const statusWords = ['pending', 'completed', 'active', 'inactive', 'approved', 'rejected', 'escalation', 'in progress', 'draft', 'published'];
    const lowerContent = content.toLowerCase();
    
    for (var i = 0; i < statusWords.length; i++) {
      if (lowerContent.includes(statusWords[i])) {
        return true;
      }
    }
    return false;
  }
  
  looksLikeAction(content) {
    const actionWords = ['click', 'update', 'edit', 'delete', 'submit', 'cancel', 'proceed', 'review', 'approve', 'reject'];
    const lowerContent = content.toLowerCase();
    
    for (var i = 0; i < actionWords.length; i++) {
      if (lowerContent.includes(actionWords[i])) {
        return true;
      }
    }
    return false;
  }
  
  looksLikeName(content) {
    // Simple name detection (capitalized words)
    return /^[A-Z][a-z]+\s+[A-Z][a-z]+/.test(content);
  }
  
  looksLikePhone(content) {
    // Phone number patterns
    const phonePatterns = [
      /\(\d{3}\)\s*\d{3}-\d{4}/,  // (555) 123-4567
      /\d{3}-\d{3}-\d{4}/,        // 555-123-4567
      /\d{3}\.\d{3}\.\d{4}/,      // 555.123.4567
      /\d{10}/                    // 5551234567
    ];
    
    for (var i = 0; i < phonePatterns.length; i++) {
      if (phonePatterns[i].test(content)) {
        return true;
      }
    }
    return false;
  }
  
  looksLikeEmail(content) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(content);
  }
  
  looksLikeDate(content) {
    const datePatterns = [
      /\d{1,2}\/\d{1,2}\/\d{2,4}/,  // MM/DD/YYYY
      /\d{1,2}-\d{1,2}-\d{2,4}/,    // MM-DD-YYYY
      /\w+\s+\d{1,2},\s+\d{4}/      // Month DD, YYYY
    ];
    
    for (var i = 0; i < datePatterns.length; i++) {
      if (datePatterns[i].test(content)) {
        return true;
      }
    }
    return false;
  }
  
  looksLikePrice(content) {
    return /\$\d+(?:\.\d{2})?/.test(content);
  }
  
  generateAnalysisReport(contentMap) {
    const report = {
      totalFrames: contentMap.length,
      totalTextNodes: 0,
      contentTypes: {},
      frameDetails: []
    };
    
    for (var i = 0; i < contentMap.length; i++) {
      const frame = contentMap[i];
      report.totalTextNodes += frame.textElements.length;
      
      const frameDetail = {
        frameName: frame.frameName,
        textNodeCount: frame.textElements.length,
        contentTypes: {}
      };
      
      for (var j = 0; j < frame.textElements.length; j++) {
        const element = frame.textElements[j];
        const contentType = element.context;
        
        // Count content types globally
        if (!report.contentTypes[contentType]) {
          report.contentTypes[contentType] = 0;
        }
        report.contentTypes[contentType]++;
        
        // Count content types per frame
        if (!frameDetail.contentTypes[contentType]) {
          frameDetail.contentTypes[contentType] = 0;
        }
        frameDetail.contentTypes[contentType]++;
      }
      
      report.frameDetails.push(frameDetail);
    }
    
    return report;
  }
}

// IntelligentContentModifier.js - AI-powered content modification engine
class IntelligentContentModifier {
  constructor() {
    this.intensityLevels = {
      1: { name: 'Minimal', temperature: 0.3, description: 'Make only essential changes' },
      2: { name: 'Medium', temperature: 0.5, description: 'Balance preservation with improvement' },
      3: { name: 'Maximum', temperature: 0.7, description: 'Comprehensive modifications' }
    };
  }

  async processModificationRequest(contentMap, userPrompt, options = {}) {
    const intensity = this.intensityLevels[options.intensity || 2];
    const prompt = this.buildAnalysisPrompt(contentMap, userPrompt, intensity);
    
    console.log('🤖 Processing modification request with prompt:', userPrompt);
    
    const aiResponse = await callGroq(prompt, null, {
      model: 'llama-3.1-8b-instant', // Use currently supported model
      temperature: intensity.temperature,
      maxTokens: 4096,
      outputFormat: 'json',
      isContentModification: true
    });
    
    if (!aiResponse.success) {
      return {
        success: false,
        error: aiResponse.error
      };
    }
    
    try {
      const modifications = JSON.parse(aiResponse.content);
      return {
        success: true,
        modifications: modifications,
        aiResponse: aiResponse.content
      };
    } catch (error) {
      console.log('Error parsing AI response:', error);
      return {
        success: false,
        error: 'Failed to parse AI response: ' + error.message
      };
    }
  }
  
  buildAnalysisPrompt(contentMap, userPrompt, intensity) {
    const contentSummary = this.summarizeContent(contentMap);
    
    return `You are a content modification assistant. Analyze the existing content and the user's request to determine what should be changed.

EXISTING CONTENT:
${JSON.stringify(contentSummary, null, 2)}

USER REQUEST: "${userPrompt}"

MODIFICATION INTENSITY: ${intensity.name} - ${intensity.description}

TASK: Determine which content elements should be modified and how. Return a JSON array of modification instructions.

CRITICAL RULES:
1. Only modify content that directly relates to the user's request
2. Keep all other content exactly the same
3. Generate realistic, appropriate replacements that match the original format and style
4. Consider the context type (address, status, action, etc.) when making modifications
5. Preserve the general structure and meaning unless explicitly asked to change it
6. For ${intensity.name} intensity: ${this.getIntensityInstructions(intensity)}

RESPONSE FORMAT - Return ONLY valid JSON:
[
  {
    "nodeId": "123:456",
    "layerName": "{{address}}",
    "shouldModify": true,
    "originalContent": "123 Main St, Phoenix AZ",
    "newContent": "789 Desert Blvd, Mesa AZ",
    "reason": "User requested address change to Mesa, AZ",
    "contentType": "address",
    "confidence": 0.95
  },
  {
    "nodeId": "123:457",
    "layerName": "Status",
    "shouldModify": false,
    "originalContent": "Escalation",
    "reason": "Not related to user's address change request",
    "contentType": "status",
    "confidence": 1.0
  }
]

IMPORTANT: Return ONLY the JSON array, no explanations or markdown formatting.`;
  }
  
  summarizeContent(contentMap) {
    const summary = {
      totalFrames: contentMap.length,
      frames: []
    };
    
    var totalContentLength = 0;
    const maxContentLength = 50000; // Limit content to prevent overly long prompts
    
    for (var i = 0; i < contentMap.length; i++) {
      const frame = contentMap[i];
      const frameSummary = {
        frameName: frame.frameName,
        textElements: []
      };
      
      for (var j = 0; j < frame.textElements.length; j++) {
        const element = frame.textElements[j];
        
        // Truncate content if it's too long
        var content = element.content || '';
        if (content.length > 200) {
          content = content.substring(0, 200) + '...';
        }
        
        totalContentLength += content.length;
        
        frameSummary.textElements.push({
          nodeId: element.nodeId,
          layerName: element.layerName,
          content: content,
          contentType: element.context,
          fontSize: element.fontSize
        });
        
        // Stop if we've reached the content limit
        if (totalContentLength > maxContentLength) {
          frameSummary.textElements.push({
            nodeId: 'truncated',
            layerName: 'Content truncated',
            content: '... (additional content truncated to prevent API limits)',
            contentType: 'notice',
            fontSize: null
          });
          console.log(`📝 Content summary truncated at ${totalContentLength} characters`);
          summary.frames.push(frameSummary);
          return summary;
        }
      }
      
      summary.frames.push(frameSummary);
    }
    
    return summary;
  }
  
  getIntensityInstructions(intensity) {
    switch (intensity.name) {
      case 'Minimal':
        return 'Make only the most essential changes that directly match the request. Preserve as much original content as possible.';
      case 'Medium':
        return 'Balance between preserving original content and making improvements. Change related content that would logically need updating.';
      case 'Maximum':
        return 'Make comprehensive modifications. Consider related content that might benefit from updates to maintain consistency.';
      default:
        return 'Make appropriate changes based on the request.';
    }
  }
  
  async applyModifications(modifications, options = {}) {
    const results = {
      success: true,
      modifiedCount: 0,
      unchangedCount: 0,
      errors: []
    };
    
    console.log(`🔧 Applying ${modifications.length} potential modifications`);
    
    // Initialize processors using global function
    if (!textNodeManager) {
      cacheManager = new CacheManager();
      textNodeManager = new TextNodeManager(cacheManager);
      dataProcessor = new DataProcessor(textNodeManager, cacheManager);
    }
    
    for (var i = 0; i < modifications.length; i++) {
      const mod = modifications[i];
      
      if (!mod.shouldModify) {
        results.unchangedCount++;
        continue;
      }
      
      try {
        const textNode = figma.getNodeById(mod.nodeId);
        
        if (!textNode) {
          results.errors.push(`Node ${mod.nodeId} not found`);
          continue;
        }
        
        if (textNode.type !== 'TEXT') {
          results.errors.push(`Node ${mod.nodeId} is not a text node`);
          continue;
        }
        
        // Load font if necessary
        if (textNode.fontName) {
          await textNodeManager.loadFontSafely(textNode.fontName);
        }
        
        // Apply the modification
        await dataProcessor.setTextSafely(textNode, mod.newContent);
        
        results.modifiedCount++;
        console.log(`✅ Modified "${mod.originalContent}" → "${mod.newContent}"`);
        
      } catch (error) {
        console.log(`❌ Error modifying node ${mod.nodeId}:`, error);
        results.errors.push(`Failed to modify "${mod.originalContent}": ${error.message}`);
      }
    }
    
    console.log(`🎯 Modification complete: ${results.modifiedCount} modified, ${results.unchangedCount} unchanged, ${results.errors.length} errors`);
    
    return results;
  }
}

// Enhanced AI Content Generator with format control
class AIContentGenerator {
  constructor() {
    this.contentTemplates = {
      'employee-profiles': {
        prompt: 'Generate employee profile data',
        fields: ['name', 'title', 'department', 'email', 'phone', 'location'],
        example: { name: 'John Doe', title: 'Software Engineer', department: 'Engineering' }
      },
      'product-cards': {
        prompt: 'Generate product catalog data',
        fields: ['name', 'price', 'category', 'description', 'rating', 'stock'],
        example: { name: 'Wireless Headphones', price: 99.99, category: 'Electronics' }
      },
      'user-testimonials': {
        prompt: 'Generate customer testimonial data',
        fields: ['name', 'company', 'role', 'testimonial', 'rating', 'date'],
        example: { name: 'Sarah Johnson', company: 'Tech Corp', testimonial: 'Great product!' }
      },
      'blog-posts': {
        prompt: 'Generate blog post metadata',
        fields: ['title', 'author', 'category', 'excerpt', 'date', 'readTime'],
        example: { title: 'Getting Started', author: 'Jane Smith', category: 'Tutorial' }
      },
      'menu-items': {
        prompt: 'Generate restaurant menu data',
        fields: ['name', 'description', 'price', 'category', 'calories', 'allergens'],
        example: { name: 'Grilled Salmon', description: 'Fresh Atlantic salmon', price: 24.99 }
      }
    };
  }

  // Create enforced system prompt for clean JSON output
  createSystemPrompt(outputFormat, recordCount, template) {
    const formatInstructions = {
      'json': 'Return ONLY a valid JSON array with no extra text, markdown, or explanations.',
      'csv': 'Return ONLY valid CSV data with headers, no extra text or explanations.',
      'tsv': 'Return ONLY valid TSV data with headers, no extra text or explanations.'
    };

    var systemPrompt = `You are a data generation assistant. Your ONLY job is to generate sample data in the exact format requested.

CRITICAL RULES:
1. ${formatInstructions[outputFormat]}
2. Generate exactly ${recordCount} records
3. No explanatory text, no markdown formatting, no code blocks
4. Response must start directly with the data structure
5. All field names must be valid for use in software applications (no spaces, special characters)
6. Content must be realistic and business-appropriate

${template ? `Generate data matching this template: ${JSON.stringify(this.contentTemplates[template].example)}` : ''}

FORMAT EXAMPLE:
${outputFormat === 'json' ? `[{"field1": "value1", "field2": "value2"}]` : 
  outputFormat === 'csv' ? `field1,field2\nvalue1,value2` : 
  `field1\tfield2\nvalue1\tvalue2`}`;

    return systemPrompt;
  }

  // Enhanced content validation
  validateContent(content, outputFormat) {
    const errors = [];
    
    // Check for inappropriate content patterns
    const inappropriatePatterns = [
      /\b(password|secret|private|confidential)\b/gi,
      /\b(hack|crack|exploit|vulnerability)\b/gi,
      /\b(illegal|criminal|fraud|scam)\b/gi
    ];

    for (const pattern of inappropriatePatterns) {
      if (pattern.test(content)) {
        errors.push('Content contains inappropriate terms');
        break;
      }
    }

    // Validate format structure
    if (outputFormat === 'json') {
      try {
        const parsed = JSON.parse(content);
        if (!Array.isArray(parsed)) {
          errors.push('JSON must be an array of objects');
        }
      } catch (e) {
        errors.push('Invalid JSON format');
      }
    } else if (outputFormat === 'csv' || outputFormat === 'tsv') {
      const separator = outputFormat === 'csv' ? ',' : '\t';
      const lines = content.split('\n').filter(line => line.trim());
      if (lines.length < 2) {
        errors.push('CSV/TSV must have at least headers and one data row');
      }
    }

    return {
      isValid: errors.length === 0,
      errors: errors
    };
  }

  // Extract clean data from AI response
  extractCleanData(rawResponse, outputFormat) {
    var content = rawResponse.trim();
    
    // Remove markdown code blocks
    content = content.replace(/```json\n?/g, '');
    content = content.replace(/```csv\n?/g, '');
    content = content.replace(/```tsv\n?/g, '');
    content = content.replace(/```\n?/g, '');
    
    // Remove common explanatory text patterns
    content = content.replace(/^Here('s|\s+is|\s+are).*/gm, '');
    content = content.replace(/^This\s+.*/gm, '');
    content = content.replace(/^Sample\s+.*/gm, '');
    content = content.replace(/^Below\s+.*/gm, '');
    
    // For JSON, extract just the array
    if (outputFormat === 'json') {
      const jsonMatch = content.match(/\[[\s\S]*\]/);
      if (jsonMatch) {
        content = jsonMatch[0];
      }
    }
    
    // Clean up extra whitespace
    content = content.trim();
    
    return content;
  }

  // Get context from selected Figma elements
  analyzeSelectionContext(selection) {
    if (!selection || selection.length === 0) {
      return null;
    }

    const textNodes = [];
    const context = {
      elementTypes: new Set(),
      layerNames: new Set(),
      textContent: new Set()
    };

    // Simple context analysis - in a real implementation this would be more sophisticated
    for (var i = 0; i < selection.length; i++) {
      const node = selection[i];
      context.elementTypes.add(node.type);
      
      if (node.name) {
        context.layerNames.add(node.name);
      }
      
      // This would need to be implemented to traverse and find text nodes
      // For now, we'll return basic context
    }

    return {
      suggestedFields: Array.from(context.layerNames).slice(0, 6),
      elementCount: selection.length,
      types: Array.from(context.elementTypes)
    };
  }
}

// Function to call Groq API with enhanced control and formatting
async function callGroq(prompt, apiKey = null, options = {}) {
  try {
    // If no API key provided, try to get from storage
    if (!apiKey) {
      const apiKeyManager = new APIKeyManager();
      const result = await apiKeyManager.getAPIKey();
      if (!result.success || !result.apiKey) {
        throw new Error('No API key found. Please set your Groq API key first.');
      }
      apiKey = result.apiKey;
    }

    // Validate API key
    const apiKeyManager = new APIKeyManager();
    const validation = apiKeyManager.validateAPIKey(apiKey);
    if (!validation.valid) {
      throw new Error(validation.error);
    }

    // Set defaults
    const config = {
      model: options.model || 'llama-3.1-8b-instant',
      temperature: options.temperature || 0.7,
      maxTokens: options.maxTokens || 1024,
      outputFormat: options.outputFormat || 'json',
      recordCount: options.recordCount || 3,
      template: options.template || null,
      useContext: options.useContext || false,
      isContentModification: options.isContentModification || false
    };

    // Prepare messages - handle content modification differently
    var messages;
    if (config.isContentModification) {
      // For content modification, the prompt already includes system instructions
      messages = [
        {
          role: 'user',
          content: prompt
        }
      ];
    } else {
      // For AI content generation, use the AIContentGenerator system prompt
      const aiGenerator = new AIContentGenerator();
      const systemPrompt = aiGenerator.createSystemPrompt(
        config.outputFormat, 
        config.recordCount, 
        config.template
      );
      
      messages = [
        {
          role: 'system',
          content: systemPrompt
        },
        {
          role: 'user',
          content: prompt
        }
      ];
    }

    // Debug logging for API requests
    const requestBody = {
      model: config.model,
      messages: messages,
      max_tokens: config.maxTokens,
      temperature: config.temperature
    };
    
    const requestBodyString = JSON.stringify(requestBody);
    console.log(`🤖 Groq API Request:`, {
      model: config.model,
      messagesCount: messages.length,
      temperature: config.temperature,
      maxTokens: config.maxTokens,
      totalRequestSize: requestBodyString.length,
      isContentModification: config.isContentModification
    });
    
    // Check for overly long requests that might cause 400 errors
    if (requestBodyString.length > 500000) { // 500KB limit
      console.log(`⚠️ Request size (${requestBodyString.length} chars) may be too large`);
      throw new Error('Request too large. Please select fewer frames or content with less text.');
    }
    
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: requestBodyString
    });

    if (!response.ok) {
      // Get detailed error information for debugging
      var errorDetails = '';
      try {
        const errorData = await response.json();
        errorDetails = JSON.stringify(errorData, null, 2);
        console.log(`❌ Groq API Error Details:`, errorData);
      } catch (parseError) {
        const errorText = await response.text();
        errorDetails = errorText;
        console.log(`❌ Groq API Error Text:`, errorText);
      }
      
      if (response.status === 401) {
        throw new Error('Invalid API key. Please check your Groq API key.');
      } else if (response.status === 429) {
        throw new Error('Rate limit exceeded. Please try again later.');
      } else if (response.status === 400) {
        throw new Error(`Bad Request (400): The request was invalid. Details: ${errorDetails}`);
      } else {
        throw new Error(`HTTP error! status: ${response.status}. Details: ${errorDetails}`);
      }
    }

    const data = await response.json();
    
    if (!data.choices || !data.choices[0] || !data.choices[0].message) {
      throw new Error('Invalid response format from Groq API');
    }
    
    // Extract clean data from response
    const rawContent = data.choices[0].message.content;
    var cleanContent;
    
    if (config.isContentModification) {
      // For content modification, just clean up the JSON without AIContentGenerator logic
      cleanContent = rawContent.trim();
      // Remove markdown code blocks
      cleanContent = cleanContent.replace(/```json\n?/g, '');
      cleanContent = cleanContent.replace(/```\n?/g, '');
      cleanContent = cleanContent.trim();
    } else {
      // For AI content generation, use the full AIContentGenerator logic
      const aiGenerator = new AIContentGenerator();
      cleanContent = aiGenerator.extractCleanData(rawContent, config.outputFormat);
      
      // Validate the cleaned content
      const contentValidation = aiGenerator.validateContent(cleanContent, config.outputFormat);
      if (!contentValidation.isValid) {
        throw new Error(`Generated content validation failed: ${contentValidation.errors.join(', ')}`);
      }
    }
    
    return {
      success: true,
      content: cleanContent,
      rawContent: rawContent,
      usage: data.usage || null,
      config: config
    };
    
  } catch (error) {
    console.log('Error calling Groq API:', error);
    return {
      success: false,
      error: error.message
    };
  }
}



