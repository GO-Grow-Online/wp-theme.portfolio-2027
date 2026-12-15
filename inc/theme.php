<?php 

// Add "styleselect" to standard TinyMCE buttons (default WordPress WYSIWYG)
function add_styleselect_to_mce( $buttons ) {
    if ( ! in_array( 'styleselect', $buttons, true ) ) {
        $pos = array_search( 'formatselect', $buttons, true );
        if ( false !== $pos ) {
            array_splice( $buttons, $pos + 1, 0, 'styleselect' );
        } else {
            array_unshift( $buttons, 'styleselect' );
        }
    }
    return $buttons;
}
add_filter( 'mce_buttons', 'add_styleselect_to_mce' );

// Add "styleselect" to default ACF WYSIWYG toolbars ("Full" and "Basic")
function add_styleselect_to_acf_toolbars( $toolbars ) {
    if ( ! empty( $toolbars ) ) {
        foreach ( $toolbars as $toolbar_name => &$rows ) {
            if ( isset( $rows[1] ) && ! in_array( 'styleselect', $rows[1], true ) ) {
                $pos = array_search( 'formatselect', $rows[1], true );
                if ( false !== $pos ) {
                    array_splice( $rows[1], $pos + 1, 0, 'styleselect' );
                } else {
                    array_unshift( $rows[1], 'styleselect' );
                }
            }
        }
        unset( $rows );
    }
    return $toolbars;
}
add_filter( 'acf/fields/wysiwyg/toolbars', 'add_styleselect_to_acf_toolbars' );

// Register custom styles in TinyMCE (Formats dropdown)
function custom_tinymce_styles( $init_array ) {
    $style_formats = array(
        array(
            'title'   => 'Paragraphe fort (p.strong)',
            'block'   => 'p',
            'classes' => 'strong',
        ),
        array(
            'title'   => 'Texte fort (span.strong)',
            'inline'  => 'span',
            'classes' => 'strong',
        ),
        array(
            'title'   => 'Paragraphe normal',
            'block'   => 'p',
        ),
    );

    $init_array['style_formats'] = json_encode( $style_formats );

    // Live preview inside the TinyMCE editor iframe
    $custom_admin_css = 'p.strong, span.strong { font-size: 1.25em; font-weight: 800; }';
    $init_array['content_style'] = isset( $init_array['content_style'] )
        ? $init_array['content_style'] . ' ' . $custom_admin_css
        : $custom_admin_css;

    return $init_array;
}
add_filter( 'tiny_mce_before_init', 'custom_tinymce_styles' );

// Remove gutenberg block library CSS from loading on the frontend
function remove_wp_block_library_css(){
	wp_dequeue_style( 'wp-block-library' );
	wp_dequeue_style( 'wp-block-library-theme' );
	wp_dequeue_style( 'classic-theme-styles' );
} 
add_action( 'wp_enqueue_scripts', 'remove_wp_block_library_css', 100 );


// Remove emojis and styles
function theme_customizations() {
    remove_action('wp_head', 'print_emoji_detection_script', 7);
    remove_action('wp_print_styles', 'print_emoji_styles');
    remove_filter('wp_mail', 'wp_staticize_emoji_for_email');
    remove_filter('the_content_feed', 'wp_staticize_emoji');
    remove_filter('comment_text_rss', 'wp_staticize_emoji');

    remove_action('wp_enqueue_scripts', 'wp_enqueue_global_styles');
    remove_action('wp_footer', 'wp_enqueue_global_styles', 1);
    remove_action('wp_body_open', 'wp_global_styles_render_svg_filters');
}
add_action('init', 'theme_customizations');


// Allow svg files in media
function cc_mime_types($mimes) {
	$mimes['svg'] = 'image/svg+xml';
	return $mimes;
}
add_filter('upload_mimes', 'cc_mime_types');


// Give "Editor" role menu edition capability
function give_editor_access_to_menus() {
    $role = get_role('editor');

    if ($role && !$role->has_cap('edit_theme_options')) {
        $role->add_cap('edit_theme_options');
    }
}
add_action( 'admin_init', 'give_editor_access_to_menus' ); 

// Admin nav customization fir editor role
function remove_menu_pages_for_editors() {
    if ( current_user_can('editor') && !current_user_can('administrator') ) {
        remove_menu_page('edit.php');                 // Articles
        // remove_menu_page('upload.php');            // Medias
        remove_menu_page('edit-comments.php');        // Comments
        // remove_menu_page('themes.php');            // Appearznce
        remove_menu_page('plugins.php');              // Plugins
        remove_menu_page('tools.php');                // Tools
        remove_menu_page('options-general.php');      // Settings
        remove_menu_page('profile.php');              // Profile
    }
}
add_action('admin_menu', 'remove_menu_pages_for_editors', 999);


// Remove "Add" and "comments" from the top admin bar for editors
function remove_admin_bar_items_for_editors($wp_admin_bar) {
    if ( current_user_can('editor') && !current_user_can('administrator') ) {
        $wp_admin_bar->remove_node('new-content');  // Remove "Créer"
        $wp_admin_bar->remove_node('comments');     // Remove l'icône des commentaires
    }
}
add_action('admin_bar_menu', 'remove_admin_bar_items_for_editors', 999);



////////////////////////////////
//// REQUIRED PLUGINS (TGM) ////
////////////////////////////////

require_once get_template_directory() . '/vendor/tgmpa/tgm-plugin-activation/class-tgm-plugin-activation.php';

add_action( 'tgmpa_register', 'register_required_plugins' );

function register_required_plugins() {

    $plugins = [
        [
            'name'      => 'GO - Image Renderer',
            'slug'      => 'pluginwordpress-image-helper-master',
            'source'    => 'https://github.com/GO-Grow-Online/plugin.wordpress-image-helper/archive/refs/heads/master.zip',
            'required'  => true,
			'force_activation'   => false,
			'force_deactivation' => false,
        ],
        [
            'name'      => 'Advanced Custom Fields PRO',
            'slug'      => 'advanced-custom-fields-pro',
            'required'  => true,
        ]
    ];

    $config = [
        'id'           => 'go-theme',
        'menu'         => 'tgmpa-install-plugins',
        'has_notices'  => true,
        'dismissable'  => false,
        'is_automatic' => false,
    ];

    tgmpa( $plugins, $config );    
}