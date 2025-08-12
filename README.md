# The Replacer - Figma Plugin

**Transform your designs with intelligent content replacement and AI-powered editing**

The Replacer is a comprehensive Figma plugin that revolutionizes how you work with dynamic content. Replace placeholder text with real data, generate content with AI, and intelligently modify existing text using natural language commands. Perfect for creating personalized resumes, product catalogs, team profiles, or any design requiring dynamic content updates.

## ✨ Key Features

### 🔄 **Smart Content Replacement**
- Replace multiple text fields instantly with JSON, CSV, or spreadsheet data
- Automatic pattern detection for consistent design elements
- Support for complex nested data structures and arrays
- Component instance compatibility with enhanced font handling

### 🤖 **AI-Powered Content Generation**
- Generate realistic sample data using natural language prompts
- Pre-built templates for common use cases (employee profiles, products, testimonials)
- Use Modify Content to select and modify content based on prompts
- Seamless integration with your existing workflows

### 🎯 **Intelligent Content Modification**
- Modify existing content using natural language commands
- Context-aware editing that understands your design intent
- Preview changes before applying them
- Adjustable modification intensity (minimal, medium, maximum)

### 📋 **Advanced Data Management**
- Save and organize up to 5 datasets for quick reuse
- Support for JSON, CSV, and TSV formats
- Smart layer name mapping with field detection
- Batch operations for efficiency

### ⚡ **Performance Optimized**
- Intelligent caching for faster operations
- Optimized font loading and component handling
- Smart target detection for complex selections
- Handles large datasets efficiently

## 🚀 Installation

### Requirements
- **Figma Desktop** (web version not supported)
- Internet connection for AI features (optional)

### Setup
1. **Download** this repository to your computer
2. **Open Figma Desktop** and go to **Plugins → Development → Import plugin from manifest...**
3. **Navigate** to the downloaded folder and select `manifest.json`
4. **Launch** the plugin from **Plugins → Development → The Replacer**

## 📝 How to Use

### Method 1: Data Replacement Workflow

#### Step 1: Prepare Your Data
Go to the **Add Data** tab and paste your content:

**JSON Example:**
```json
[
  {
    "name": "Sarah Chen",
    "title": "Senior Designer",
    "email": "sarah.chen@company.com",
    "skills": [
      { "skill": "UI/UX Design" },
      { "skill": "Prototyping" },
      { "skill": "Design Systems" }
    ]
  },
  {
    "name": "Mike Johnson",
    "title": "Frontend Developer",
    "email": "mike.j@company.com",
    "skills": [
      { "skill": "React" },
      { "skill": "TypeScript" },
      { "skill": "CSS" }
    ]
  }
]
```

**CSV/Spreadsheet Example:**
```
name,title,location,status
Alice Smith,Product Manager,San Francisco,Active
Bob Wilson,Engineer,Austin,Pending
```

#### Step 2: Map Your Layers
1. **Select** frames or groups containing text layers
2. Go to **Map Data** tab and click **"Find Data"** for your dataset
3. **Map** layer names to data fields automatically
4. Click **"Map Data"** to rename layers to `{{fieldname}}` format

#### Step 3: Apply Content
1. Go to **Content** tab
2. **Select** your design elements (frames, groups, components)
3. Click **"Apply All"** for bulk updates or **"Apply"** for individual records

### Method 2: AI Content Generation

#### Step 1: Configure AI (One-time setup)
1. Go to **AI Settings** tab
2. Get a free API key from [console.groq.com](https://console.groq.com/keys)
3. Enter your API key and click **"Save Key"**

#### Step 2: Generate Content
1. Choose a **content template** or write a custom prompt
2. Adjust **parameters** (creativity, length, output format)
3. Click **"Generate Content"** to create sample data
4. The generated content appears in **Add Data** tab ready to use

#### Step 3: Use Generated Data
Follow the standard data replacement workflow above with your AI-generated content.

### Method 3: Intelligent Content Modification

#### Step 1: Analyze Your Design
1. **Select** frames containing text you want to modify
2. Go to **Modify Content** tab
3. Click **"Analyze Selection"** to understand your content

#### Step 2: Describe Your Changes
Write natural language commands like:
- *"Update all addresses to Phoenix, AZ locations"*
- *"Change status from pending to completed"*
- *"Make descriptions more professional"*
- *"Translate names to Spanish"*

#### Step 3: Preview and Apply
1. Click **"Preview Changes"** to see proposed modifications
2. Review the changes and adjust intensity if needed
3. Click **"Apply Changes"** to update your design

## 🎯 Advanced Features

### Nested Data Support
Access nested properties and arrays:
- `{{experience[0].company}}` - First job's company name
- `{{skills[1].name}}` - Second skill in the list
- `{{address.city}}` - City from nested address object

### Component Instance Optimization
- Automatic font loading for component instances
- Enhanced text replacement in complex component hierarchies
- Preserved component overrides and styling

### Batch Operations
- Process multiple frames simultaneously
- Automatic data cycling for multiple targets
- Smart pattern recognition for consistent results

## 💡 Pro Tips

### Data Organization
- **Keep text layers in frames or groups** for best results
- **Use consistent naming** for similar design elements
- **Group related content** together for easier management

### Performance Optimization
- **Select specific targets** rather than entire pages
- **Use smaller datasets** for initial testing
- **Group similar operations** together

### AI Content Generation
- **Be specific in prompts** for better results
- **Use templates** for common use cases
- **Adjust creativity** based on your needs
- **Preview generated content** before applying

### Content Modification
- **Start with minimal intensity** for subtle changes
- **Use specific language** in modification requests
- **Preview changes** before applying to avoid surprises
- **Analyze selection first** for better AI understanding

## 🔧 Troubleshooting

### Common Issues

**"Missing JSON keys" error:**
- Verify layer names match your data fields exactly
- Ensure you're using `{{field_name}}` format
- Check JSON validity with an online validator

**Performance issues:**
- Select fewer elements at once
- Use smaller datasets for testing
- Close other plugins while running operations

**AI features not working:**
- Verify your API key is configured correctly
- Check your internet connection
- Ensure you're using valid prompts

**Font loading problems:**
- Use Figma Desktop (required for font access)
- Ensure text layers aren't locked
- Try with simpler font combinations first

### Best Practices

1. **Start small** - Test with simple data before scaling up
2. **Organize your layers** - Use frames and groups consistently
3. **Validate data** - Always check your data format before applying
4. **Save frequently** - Use dataset saving for reusable content
5. **Preview changes** - Use preview features to avoid mistakes

## 📄 Use Cases

**Design Systems & Prototyping:**
- Employee directory pages
- Product catalog layouts
- User profile cards
- Dashboard content

**Marketing & Sales:**
- Customer testimonials
- Case study layouts
- Product feature lists
- Pricing tables

**Content Creation:**
- Blog post layouts
- Event listings
- Menu designs
- Social media templates

**Localization & Testing:**
- Multi-language content
- A/B testing variations
- Accessibility testing
- Content length testing

Transform your Figma workflow today with intelligent content replacement! 🎨
